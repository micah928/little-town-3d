import { getAudioAsset, type AudioAsset } from "./audio-manifest";
import { AUDIO_BUSES, busLevel, DEFAULT_AUDIO_SETTINGS, effectiveMuted, masterGain, type AudioBus, type AudioSettings } from "./audio-types";

declare global {
  interface Window {
    __ltAudioCtx?: AudioContext;
    __ltAudioIntent?: "sound" | "muted" | null;
    __ltAudioWarmup?: HTMLAudioElement;
  }
}

interface TrackEntry {
  asset: AudioAsset;
  bus: AudioBus;
  element: HTMLAudioElement;
  /** Null when the graph is bypassed: Chrome mutes a media element source fed from a file:// origin. */
  source: MediaElementAudioSourceNode | null;
  gain: GainNode | null;
  /** 0..1 fade factor, only meaningful on the bypassed path. */
  fade: number;
  rampTimer: number | null;
  stopTimer: number | null;
  primed: boolean;
}

interface EffectEntry {
  id: string;
  bus: AudioBus;
  /** Caller multiplier, kept so a slider move can re-derive the level. */
  scale: number;
  /** Manifest gain of the asset, likewise kept for recomputation. */
  assetGain: number;
  /** Effective gain currently applied; diagnostics read it. */
  level: number;
  element: HTMLAudioElement;
  source: MediaElementAudioSourceNode | null;
  gain: GainNode | null;
}

const FADE_SECONDS = 7;
const FIRST_FADE_SECONDS = 2.5;
const PREVIEW_SECONDS = 7;
const CURVE_POINTS = 64;

function waitForMedia(element: HTMLAudioElement, timeout = 6000): Promise<void> {
  if (element.readyState >= 2) return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      element.removeEventListener("loadedmetadata", done);
      element.removeEventListener("error", done);
      resolve();
    };
    element.addEventListener("loadedmetadata", done, { once: true });
    element.addEventListener("error", done, { once: true });
    window.setTimeout(done, timeout);
  });
}

/**
 * Single-file builds inline every asset as base64 inside a text/plain block and
 * publish this path -> block-id map before the app module runs. Reading the block
 * lazily keeps the 60 MB payload out of the JS heap until an asset is first used.
 */
type InlineAudioMap = Record<string, string>;
const inlineAudioSrcCache = new Map<string, string>();

function inlineAudioSrc(path: string): string | null {
  const map = (globalThis as { __LT_AUDIO_INLINE__?: InlineAudioMap }).__LT_AUDIO_INLINE__;
  const blockId = map?.[path];
  if (!blockId) return null;
  const cached = inlineAudioSrcCache.get(path);
  if (cached) return cached;
  if (typeof document === "undefined") return null;
  const block = document.getElementById(blockId);
  const base64 = block?.textContent?.replace(/\s+/g, "") ?? "";
  if (!base64) return null;
  const src = "data:audio/mpeg;base64," + base64;
  // Drop the DOM copy: the data URI now owns the only base64 string.
  block!.textContent = "";
  inlineAudioSrcCache.set(path, src);
  return src;
}

export function audioUrl(path: string): string {
  const inline = inlineAudioSrc(path);
  if (inline) return inline;
  const base = new URL("audio/", document.baseURI);
  return new URL(path, base).href;
}

/**
 * Chrome gives every file:// document its own opaque origin, so a media element
 * routed into Web Audio counts as cross-origin and the graph outputs silence:
 * a double-clicked build looks alive and stays mute. Under file:// the elements
 * therefore play directly and carry their own volume.
 */
export function mediaElementPlayback(protocol = typeof location !== "undefined" ? location.protocol : ""): boolean {
  return protocol === "file:";
}

const OGG_MIME = 'audio/ogg; codecs="vorbis"';
let oggSupport: boolean | null = null;

/** Safari historically ships no Ogg Vorbis decoder; MP3 is the compatibility fallback. */
export function supportsOgg(): boolean {
  if (oggSupport !== null) return oggSupport;
  if (typeof document === "undefined") {
    oggSupport = true;
    return oggSupport;
  }
  try {
    oggSupport = document.createElement("audio").canPlayType(OGG_MIME) !== "";
  } catch {
    oggSupport = true;
  }
  return oggSupport;
}

export function audioSourcePath(asset: AudioAsset): string {
  return asset.path;
}

export function equalPowerCurves(from: number, to: number): { out: Float32Array; in: Float32Array } {
  const out = new Float32Array(CURVE_POINTS);
  const into = new Float32Array(CURVE_POINTS);
  for (let i = 0; i < CURVE_POINTS; i += 1) {
    const t = i / (CURVE_POINTS - 1);
    out[i] = from * Math.cos((t * Math.PI) / 2);
    into[i] = to * Math.sin((t * Math.PI) / 2);
  }
  return { out, in: into };
}

export class AudioManager {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private buses = new Map<AudioBus, GainNode>();
  private entries = new Map<AudioBus, TrackEntry>();
  private effects = new Set<EffectEntry>();
  /** A failed URL is locked until the user explicitly retries: snapshot ticks must not hammer it. */
  private failures = new Map<string, string>();
  private settings: AudioSettings = { ...DEFAULT_AUDIO_SETTINGS };
  private listeners = new Set<(message: string) => void>();
  private suspendedForVisibility = false;
  private ambienceDamping = 1;
  private warmup: HTMLAudioElement | null = null;
  private warmupUsed = false;
  private media = new Set<HTMLAudioElement>();
  /** Next-track elements fetched ahead of the hand-off; adopted by createEntry, never played twice. */
  private preloaded = new Map<string, HTMLAudioElement>();
  /** The next-track fetch waits for the current BGM to have enough data to start. */
  private preloadTimer: number | null = null;
  private preloadTarget: string | null = null;
  private pendingAttach: { node: AudioNode; bus: AudioBus }[] = [];
  /** Elements paused by a visibility change, restored when the tab returns. */
  private effectStats = { started: 0, failed: 0, retried: 0, lastFailure: null as string | null };
  private hiddenPaused: HTMLAudioElement[] = [];
  private directMedia = false;
  private lifecycle = "visible";

  isRunning(): boolean {
    return this.context?.state === "running";
  }

  getAudioContext(): AudioContext | null {
    return this.context;
  }

  getBusOutput(bus: AudioBus): GainNode | null {
    return this.buses.get(bus) ?? null;
  }

  /** Route an outside node into a bus; if the graph is not built yet, attach on start. Never bypasses master. */
  attachToBus(node: AudioNode, bus: AudioBus): () => void {
    const existing = this.buses.get(bus);
    if (existing) {
      node.connect(existing);
      return () => {
        try {
          node.disconnect(existing);
        } catch {
          /* already disconnected */
        }
      };
    }
    const pending = { node, bus };
    this.pendingAttach.push(pending);
    return () => {
      const index = this.pendingAttach.indexOf(pending);
      if (index >= 0) this.pendingAttach.splice(index, 1);
    };
  }

  contextState(): string {
    return this.context?.state ?? "closed";
  }

  /** Read-only element handle for acceptance probes; playback never calls it. */
  trackElement(bus: AudioBus): HTMLAudioElement | null {
    return this.entries.get(bus)?.element ?? null;
  }

  diagnostics(): Record<string, unknown> {
    return {
      effectStats: { ...this.effectStats },
      running: this.isRunning(),
      contextState: this.contextState(),
      mode: this.directMedia ? "element" : "graph",
      lifecycle: this.lifecycle,
      trackIds: [...this.entries.values()].map((entry) => entry.asset.id),
      master: this.master?.gain.value ?? null,
      buses: Object.fromEntries([...this.buses].map(([bus, gain]) => [bus, gain.gain.value])),
      tracks: [...this.entries].map(([bus, entry]) => ({
        bus,
        id: entry.asset.id,
        paused: entry.element.paused,
        currentTime: Number(entry.element.currentTime.toFixed(2)),
        readyState: entry.element.readyState,
        networkState: entry.element.networkState,
        preload: entry.element.preload,
        currentSrc: entry.element.currentSrc,
        bufferedSeconds: entry.element.buffered.length > 0
          ? Number((entry.element.buffered.end(entry.element.buffered.length - 1) - entry.element.buffered.start(0)).toFixed(2))
          : 0,
        duration: Number.isFinite(entry.element.duration) ? Number(entry.element.duration.toFixed(2)) : null,
        error: entry.element.error?.code ?? null,
        gain: entry.gain ? Number(entry.gain.gain.value.toFixed(3)) : Number(entry.element.volume.toFixed(3)),
        primed: entry.primed,
      })),
      settings: this.settings,
      failures: [...this.failures.entries()],
      effects: [...this.effects].map((effect) => `${effect.id}@${effect.bus}:${effect.level.toFixed(3)}x${effect.scale}`),
      ambienceDamping: this.ambienceDamping,
      warmup: this.warmup ? {
        src: this.warmup.currentSrc,
        readyState: this.warmup.readyState,
        paused: this.warmup.paused,
        muted: this.warmup.muted,
        used: this.warmupUsed,
      } : null,
    };
  }

  onError(listener: (message: string) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private reportError(message: string): void {
    for (const listener of this.listeners) listener(message);
  }

  async start(): Promise<void> {
    if (this.context) {
      if (this.context.state === "suspended") await this.context.resume().catch(() => undefined);
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) throw new Error("AudioContext is unavailable");
    // The splash may already have created a context inside the click gesture.
    const context = window.__ltAudioCtx ?? new Ctor();
    window.__ltAudioCtx = context;
    this.context = context;
    this.directMedia = mediaElementPlayback();
    this.warmup = window.__ltAudioWarmup ?? null;
    this.master = context.createGain();
    this.master.gain.value = masterGain(this.settings);
    this.master.connect(context.destination);
    for (const bus of AUDIO_BUSES) {
      const gain = context.createGain();
      gain.gain.value = busLevel(this.settings, bus);
      gain.connect(this.master);
      this.buses.set(bus, gain);
    }
    for (const { node, bus } of this.pendingAttach) {
      const target = this.buses.get(bus);
      if (target) node.connect(target);
    }
    this.pendingAttach.length = 0;
    if (context.state === "suspended") await context.resume().catch(() => undefined);
  }

  applySettings(settings: AudioSettings): void {
    this.settings = settings;
    if (!this.context || !this.master) return;
    const now = this.context.currentTime;
    this.master.gain.setTargetAtTime(masterGain(settings), now, 0.04);
    for (const bus of AUDIO_BUSES) {
      const volume = bus === "ambience" ? busLevel(settings, bus) * this.ambienceDamping : busLevel(settings, bus);
      this.buses.get(bus)?.gain.setTargetAtTime(volume, now, 0.04);
    }
    if (this.directMedia) for (const entry of this.entries.values()) this.applyEntryVolume(entry);
    for (const effect of this.effects) this.applyEffectLevel(effect);
    this.sweepOrphans();
  }

  setAmbienceDamping(factor: number): void {
    this.ambienceDamping = Math.min(1, Math.max(0, factor));
    if (!this.context) return;
    const now = this.context.currentTime;
    this.buses.get("ambience")?.gain.setTargetAtTime(
      busLevel(this.settings, "ambience") * this.ambienceDamping,
      now,
      0.2,
    );
    if (this.directMedia) {
      for (const entry of this.entries.values()) this.applyEntryVolume(entry);
    }
    for (const effect of this.effects) {
      if (effect.bus === "ambience") this.applyEffectLevel(effect);
    }
  }

  /** Total linear gain the element itself has to reproduce: master × bus × asset. */
  private entryTarget(entry: TrackEntry): number {
    if (effectiveMuted(this.settings)) return 0;
    const bus = entry.bus === "ambience"
      ? busLevel(this.settings, entry.bus) * this.ambienceDamping
      : busLevel(this.settings, entry.bus);
    return Math.max(0, Math.min(1, masterGain(this.settings) * bus * entry.asset.gain));
  }

  private applyEntryVolume(entry: TrackEntry): void {
    if (entry.gain) return;
    entry.element.volume = Math.max(0, Math.min(1, this.entryTarget(entry) * entry.fade));
  }

  /**
   * Effective gain of a one-shot. On the graph path the master/bus nodes already
   * carry the sliders, so only the asset gain and the caller multiplier belong
   * here; on the bypassed path the element has to reproduce the whole chain.
   */
  private effectTarget(bus: AudioBus, assetGain: number, scale: number): number {
    if (effectiveMuted(this.settings)) return 0;
    if (!this.directMedia) return Math.max(0, assetGain * scale);
    const busGain = bus === "ambience"
      ? busLevel(this.settings, bus) * this.ambienceDamping
      : busLevel(this.settings, bus);
    return Math.max(0, Math.min(1, masterGain(this.settings) * busGain * assetGain * scale));
  }

  /** A slider or mute change has to reach sounds that are already ringing. */
  private applyEffectLevel(entry: EffectEntry): void {
    const level = this.effectTarget(entry.bus, entry.assetGain, entry.scale);
    entry.level = level;
    if (entry.gain) {
      const now = this.context?.currentTime ?? 0;
      entry.gain.gain.setTargetAtTime(Math.max(0.0001, level), now, 0.02);
      return;
    }
    entry.element.volume = Math.max(0, Math.min(1, level));
  }

  /** The bypassed path has no GainNode to ramp, so the fade runs on the element volume. */
  private rampEntry(entry: TrackEntry, to: number, duration: number): void {
    if (entry.rampTimer !== null) {
      window.clearInterval(entry.rampTimer);
      entry.rampTimer = null;
    }
    const target = Math.max(0, Math.min(1, to));
    const from = entry.fade;
    const steps = duration <= 0 ? 1 : Math.max(2, Math.min(40, Math.round(duration * 8)));
    if (steps <= 1) {
      entry.fade = target;
      this.applyEntryVolume(entry);
      return;
    }
    let step = 0;
    entry.rampTimer = window.setInterval(() => {
      step += 1;
      entry.fade = from + (target - from) * (step / steps);
      this.applyEntryVolume(entry);
      if (step >= steps && entry.rampTimer !== null) {
        window.clearInterval(entry.rampTimer);
        entry.rampTimer = null;
      }
    }, Math.max(16, (duration * 1000) / steps));
  }

  private createEntry(asset: AudioAsset, bus: AudioBus): TrackEntry {
    const context = this.context;
    const busNode = this.buses.get(bus);
    if (!context || !busNode) throw new Error("Audio graph is not started");
    const cached = bus === "bgm" ? this.preloaded.get(asset.id) ?? null : null;
    const warm = !cached && !this.warmupUsed && bus === "bgm" ? this.warmup : null;
    const element = cached ?? warm ?? new Audio();
    if (cached) this.preloaded.delete(asset.id);
    this.media.add(element);
    const targetSrc = audioUrl(audioSourcePath(asset));
    let primed = cached !== null;
    if (warm) {
      this.warmupUsed = true;
      warm.muted = false;
      warm.volume = 1;
      const warmAttr = warm.getAttribute("src");
      primed = warmAttr === targetSrc || warm.src === targetSrc || warm.currentSrc === targetSrc;
      if (!primed) warm.pause();
    }
    if (!primed) element.src = targetSrc;
    element.preload = "auto";
    element.loop = true;
    const loopable = element as HTMLAudioElement & { loopStart: number; loopEnd: number };
    loopable.loopStart = asset.loopStart;
    loopable.loopEnd = asset.loopEnd ?? asset.duration;
    if (this.directMedia) {
      element.volume = 0;
      return { asset, bus, element, source: null, gain: null, fade: 0, rampTimer: null, stopTimer: null, primed };
    }
    const source = context.createMediaElementSource(element);
    const gain = context.createGain();
    gain.gain.value = 0;
    source.connect(gain);
    gain.connect(busNode);
    return { asset, bus, element, source, gain, fade: 1, rampTimer: null, stopTimer: null, primed };
  }

  private cleanupEntry(entry: TrackEntry): void {
    if (entry.stopTimer !== null) {
      window.clearTimeout(entry.stopTimer);
      entry.stopTimer = null;
    }
    if (entry.rampTimer !== null) {
      window.clearInterval(entry.rampTimer);
      entry.rampTimer = null;
    }
    entry.element.pause();
    entry.element.removeAttribute("src");
    entry.element.load();
    try {
      entry.source?.disconnect();
    } catch {
      // Already disconnected by a previous failure or stop.
    }
    try {
      entry.gain?.disconnect();
    } catch {
      // Already disconnected.
    }
  }

  private failEntry(bus: AudioBus, entry: TrackEntry, key: string, message: string): void {
    this.failures.set(key, message);
    if (this.entries.get(bus) === entry) this.entries.delete(bus);
    this.cleanupEntry(entry);
    this.reportError(message);
  }

  /**
   * Fetch the track the clock will want next, without starting it and without
   * decoding every asset. One spare element at most; adopted on hand-off.
   */
  preload(id: string | null): void {
    if (!id || !this.context) return;
    const asset = getAudioAsset(id);
    if (!asset || this.preloaded.has(asset.id) || this.entries.get("bgm")?.asset.id === asset.id) return;
    if (this.preloaded.size >= 1) {
      for (const [key, stale] of this.preloaded) {
        stale.removeAttribute("src");
        stale.load();
        this.media.delete(stale);
        this.preloaded.delete(key);
      }
    }
    const element = new Audio();
    element.preload = "auto";
    element.volume = 0;
    element.loop = true;
    element.src = audioUrl(audioSourcePath(asset));
    this.media.add(element);
    this.preloaded.set(asset.id, element);
  }

  /**
   * Queue the next-track fetch behind the base BGM: on a slow first load an
   * immediate spare element competes for the same connections as the track the
   * listener is waiting to hear.
   */
  preloadWhenBaseReady(id: string | null): void {
    this.preloadTarget = id;
    if (id === null) {
      if (this.preloadTimer !== null) {
        window.clearTimeout(this.preloadTimer);
        this.preloadTimer = null;
      }
      return;
    }
    if (this.preloadTimer !== null) return;
    const tick = (): void => {
      this.preloadTimer = null;
      const target = this.preloadTarget;
      if (!target) return;
      const bgm = this.entries.get("bgm")?.element;
      if (bgm && bgm.readyState < 2) {
        this.preloadTimer = window.setTimeout(tick, 1000);
        return;
      }
      this.preloadTarget = null;
      this.preload(target);
    };
    this.preloadTimer = window.setTimeout(tick, 1000);
  }

  private warmupMatchesTarget(targetSrc: string): boolean {
    const warm = this.warmup;
    if (!warm) return false;
    return warm.getAttribute("src") === targetSrc || warm.src === targetSrc || warm.currentSrc === targetSrc;
  }

  private releaseUnusedWarmup(): void {
    this.warmupUsed = true;
    const warm = this.warmup;
    if (!warm) return;
    warm.pause();
    warm.removeAttribute("src");
    warm.load();
    this.media.delete(warm);
  }

  /** Clear the failure lock so the next snapshot (or the panel button) can retry. */
  retryFailed(): void {
    this.failures.clear();
  }

  private scheduleStop(entry: TrackEntry, delay: number): void {
    if (entry.stopTimer !== null) window.clearTimeout(entry.stopTimer);
    entry.stopTimer = window.setTimeout(() => {
      entry.element.pause();
      entry.element.removeAttribute("src");
      entry.element.load();
      if (entry.rampTimer !== null) {
        window.clearInterval(entry.rampTimer);
        entry.rampTimer = null;
      }
      try {
        entry.source?.disconnect();
        entry.gain?.disconnect();
      } catch {
        // Already disconnected.
      }
      entry.stopTimer = null;
    }, Math.max(0, delay * 1000 + 30));
  }

  private fadeIn(entry: TrackEntry, target: number, duration: number): void {
    const context = this.context;
    if (!context) return;
    if (!entry.gain) {
      entry.fade = 0;
      this.rampEntry(entry, 1, duration);
      return;
    }
    const now = context.currentTime;
    entry.gain.gain.cancelScheduledValues(now);
    entry.gain.gain.setValueAtTime(0, now);
    if (duration <= 0) {
      entry.gain.gain.setValueAtTime(target, now);
      return;
    }
    entry.gain.gain.linearRampToValueAtTime(target, now + duration);
  }

  private crossfadeOut(entry: TrackEntry, duration: number): void {
    const context = this.context;
    if (!context) return;
    if (!entry.gain) {
      this.rampEntry(entry, 0, duration);
      this.scheduleStop(entry, duration);
      return;
    }
    const now = context.currentTime;
    const current = entry.gain.gain.value;
    entry.gain.gain.cancelScheduledValues(now);
    entry.gain.gain.setValueAtTime(current, now);
    if (duration <= 0) {
      entry.gain.gain.setValueAtTime(0, now);
    } else {
      const curve = new Float32Array(CURVE_POINTS);
      for (let i = 0; i < CURVE_POINTS; i += 1) curve[i] = current * Math.cos(((i / (CURVE_POINTS - 1)) * Math.PI) / 2);
      entry.gain.gain.setValueCurveAtTime(curve, now, duration);
    }
    this.scheduleStop(entry, duration);
  }

  private crossfadeIn(entry: TrackEntry, target: number, duration: number): void {
    const context = this.context;
    if (!context) return;
    if (!entry.gain) {
      entry.fade = 0;
      this.rampEntry(entry, 1, duration);
      return;
    }
    const now = context.currentTime;
    entry.gain.gain.cancelScheduledValues(now);
    entry.gain.gain.setValueAtTime(0, now);
    if (duration <= 0) {
      entry.gain.gain.setValueAtTime(target, now);
      return;
    }
    const curve = new Float32Array(CURVE_POINTS);
    for (let i = 0; i < CURVE_POINTS; i += 1) curve[i] = target * Math.sin(((i / (CURVE_POINTS - 1)) * Math.PI) / 2);
    entry.gain.gain.setValueCurveAtTime(curve, now, duration);
  }

  async play(bus: AudioBus, id: string | null, duration = FADE_SECONDS): Promise<void> {
    if (!this.context || !this.master) return;
    // A hidden or BFCache page must not restart a track the lifecycle just paused.
    if (this.lifecycle !== "visible" && id) return;
    const previous = this.entries.get(bus);
    if (!id) {
      if (previous) {
        this.entries.delete(bus);
        this.crossfadeOut(previous, Math.min(duration, 2));
      }
      return;
    }
    const asset = getAudioAsset(id);
    if (!asset) return;
    const key = `${bus}:${asset.id}:${audioUrl(audioSourcePath(asset))}`;
    if (this.failures.has(key)) return;
    if (previous?.asset.id === id) {
      if (previous.element.paused) {
        void previous.element.play().catch((error: unknown) => {
          this.failEntry(bus, previous, key, `音频播放失败：${asset.id}（${String(error)}）`);
        });
      }
      return;
    }
    if (bus === "bgm" && !this.warmupUsed && this.warmup) {
      if (this.warmupMatchesTarget(audioUrl(audioSourcePath(asset)))) await waitForMedia(this.warmup);
      else this.releaseUnusedWarmup();
    }
    // A concurrent call for the same bus may have taken over while this one was awaiting media.
    if (this.entries.get(bus) !== previous) return;
    let entry: TrackEntry;
    try {
      entry = this.createEntry(asset, bus);
    } catch (error) {
      this.failures.set(key, String(error));
      this.reportError(`音频加载失败：${asset.id}（${String(error)}）`);
      return;
    }
    // The bypassed path fades the element's own volume, which entryTarget already
    // scales by the asset gain; only the graph path needs that gain on the node.
    const target = entry.gain ? Math.max(0.0001, asset.gain) : 1;
    entry.element.addEventListener(
      "error",
      () => this.failEntry(bus, entry, key, `音频加载失败：${asset.id}`),
      { once: true },
    );
    this.entries.set(bus, entry);
    this.sweepOrphans();
    if (!entry.primed) entry.element.currentTime = Math.max(0, asset.loopStart);
    try {
      if (entry.element.paused) await entry.element.play();
      this.failures.delete(key);
    } catch (error) {
      this.failEntry(bus, entry, key, `音频播放失败：${asset.id}（${String(error)}）`);
      return;
    }
    if (previous) {
      this.crossfadeOut(previous, duration);
      this.crossfadeIn(entry, target, duration);
    } else {
      this.fadeIn(entry, target, Math.min(duration, FIRST_FADE_SECONDS));
    }
  }

  /** Drop a one-shot for good: unregister, free the element, detach the nodes. */
  private releaseEffect(entry: EffectEntry): void {
    if (!this.effects.delete(entry)) return;
    this.media.delete(entry.element);
    entry.element.pause();
    entry.element.removeAttribute("src");
    entry.element.load();
    try { entry.source?.disconnect(); } catch { /* already disconnected */ }
    try { entry.gain?.disconnect(); } catch { /* already disconnected */ }
  }

  /** One-shot SFX on any bus; never starts an AudioContext itself. */
  async playEffect(id: string, volumeScale = 1, bus: AudioBus = "events", restart = false, durationSeconds = 0): Promise<boolean> {
    if (this.lifecycle !== "visible") return false;
    if (!this.context || !this.master || !this.isRunning() || effectiveMuted(this.settings)) return false;
    const asset = getAudioAsset(id);
    if (restart) for (const effect of [...this.effects]) if (effect.id === id && effect.bus === bus) this.releaseEffect(effect);
    const busNode = this.buses.get(bus);
    if (!asset || !busNode) return false;
    const element = new Audio();
    this.media.add(element);
    element.src = audioUrl(audioSourcePath(asset));
    element.preload = "auto";
    element.loop = false;
    let source: MediaElementAudioSourceNode | null = null;
    let gain: GainNode | null = null;
    const scale = Math.max(0, Math.min(2, volumeScale));
    const level = this.effectTarget(bus, asset.gain, scale);
    if (this.directMedia) {
      element.volume = Math.max(0, Math.min(1, level));
    } else {
      try {
        source = this.context.createMediaElementSource(element);
      } catch (error) {
        this.reportError(`音效加载失败：${asset.id}（${String(error)}）`);
        return false;
      }
      gain = this.context.createGain();
      gain.gain.value = Math.max(0.0001, level);
      source.connect(gain);
      gain.connect(busNode);
    }
    const entry: EffectEntry = { id: asset.id, bus, scale, assetGain: asset.gain, level, element, source, gain };
    let clipTimer: number | null = null;
    const cleanup = () => {
      if (clipTimer !== null) window.clearTimeout(clipTimer);
      this.releaseEffect(entry);
    };
    element.addEventListener("ended", cleanup, { once: true });
    element.addEventListener("error", () => {
      this.effectStats.failed += 1;
      this.effectStats.lastFailure = `${asset.id} 加载失败`;
      cleanup();
      this.reportError(`音效加载失败：${asset.id}`);
    }, { once: true });
    this.effects.add(entry);
    // A one-shot may borrow a long recording for a short cue; a loop bed is
    // previewed for a few seconds so a slider commit never stacks a full minute.
    const clipSeconds = durationSeconds > 0 ? Math.min(durationSeconds, asset.duration) : asset.loop ? PREVIEW_SECONDS : 0;
    if (clipSeconds > 0) {
      clipTimer = window.setTimeout(() => { if (this.effects.has(entry)) cleanup(); }, clipSeconds * 1000);
    }
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await element.play();
        this.effectStats.started += 1;
        return true;
      } catch (error) {
        if (attempt === 1) {
          this.effectStats.failed += 1;
          this.effectStats.lastFailure = `${asset.id} 播放失败`;
          cleanup();
          this.reportError(`音效播放失败：${asset.id}（${String(error)}）`);
          return false;
        }
        // A short element can lose the very first play() while its buffer loads.
        this.effectStats.retried += 1;
        await new Promise((resolve) => window.setTimeout(resolve, 180));
        if (!this.effects.has(entry)) return false;
      }
    }
    return false;
  }

  async stopAll(duration = 1.2): Promise<void> {
    if (this.preloadTimer !== null) {
      window.clearTimeout(this.preloadTimer);
      this.preloadTimer = null;
    }
    this.preloadTarget = null;
    for (const bus of AUDIO_BUSES) await this.play(bus, null, duration);
    for (const effect of [...this.effects]) this.releaseEffect(effect);
    this.sweepOrphans();
  }

  /** A superseded duplicate must never keep looping: silence and detach any element no entry owns. */
  private sweepOrphans(): void {
    for (const element of [...this.media]) {
      if (element === this.warmup && !this.warmupUsed) continue;
      if ([...this.preloaded.values()].includes(element)) continue;
      let managed = false;
      for (const entry of this.entries.values()) {
        if (entry.element === element) {
          managed = true;
          break;
        }
      }
      if (!managed) {
        for (const effect of this.effects) {
          if (effect.element === element) {
            managed = true;
            break;
          }
        }
      }
      if (managed) continue;
      element.pause();
      element.removeAttribute("src");
      element.load();
      this.media.delete(element);
    }
  }

  async suspendForVisibility(): Promise<void> {
    if (!this.context || this.context.state !== "running") return;
    this.suspendedForVisibility = true;
    // Suspending the graph silences the wired path; elements that play straight
    // to the speakers under file:// have to be paused by hand.
    if (this.directMedia) {
      this.hiddenPaused = [];
      for (const entry of this.entries.values()) {
        if (!entry.element.paused) {
          entry.element.pause();
          this.hiddenPaused.push(entry.element);
        }
      }
      for (const effect of this.effects) {
        if (!effect.element.paused) {
          effect.element.pause();
          this.hiddenPaused.push(effect.element);
        }
      }
    }
    await this.context.suspend().catch(() => undefined);
  }

  async resumeFromVisibility(): Promise<void> {
    if (!this.context || !this.suspendedForVisibility) return;
    this.suspendedForVisibility = false;
    await this.context.resume().catch(() => undefined);
    for (const element of this.hiddenPaused) {
      if (element.isConnected || this.media.has(element)) void element.play().catch(() => undefined);
    }
    this.hiddenPaused = [];
  }

  /** pagehide: a normal unload releases every element; a BFCache entry only suspends. */
  handlePageHide(persisted: boolean): void {
    this.lifecycle = persisted ? "bfcache" : "hidden";
    if (persisted) {
      void this.suspendForVisibility();
      return;
    }
    for (const entry of this.entries.values()) entry.element.pause();
    for (const effect of [...this.effects]) this.releaseEffect(effect);
  }

  /** pageshow from BFCache resumes the same tracks, never a new graph. */
  handlePageShow(_persisted: boolean): void {
    this.lifecycle = "visible";
    if (this.suspendedForVisibility) {
      void this.resumeFromVisibility();
      return;
    }
    // A non-BFCache return has no suspended graph, only tracks paused by
    // handlePageHide; resume those and leave one-shot effects finished.
    for (const entry of this.entries.values()) {
      if (entry.element.paused) void entry.element.play().catch(() => undefined);
    }
  }

  async dispose(): Promise<void> {
    for (const effect of [...this.effects]) {
      this.effects.delete(effect);
      effect.element.pause();
      effect.element.removeAttribute("src");
      effect.element.load();
      try { effect.source?.disconnect(); } catch { /* already disconnected */ }
      try { effect.gain?.disconnect(); } catch { /* already disconnected */ }
    }
    await this.stopAll(0.05);
    if (this.context) await this.context.close().catch(() => undefined);
    this.context = null;
    this.master = null;
    this.buses.clear();
    this.entries.clear();
    this.failures.clear();
    for (const [, element] of this.preloaded) {
      element.removeAttribute("src");
      element.load();
      this.media.delete(element);
    }
    this.preloaded.clear();
  }
}

let singleton: AudioManager | null = null;

export function getAudioManager(): AudioManager {
  if (!singleton) singleton = new AudioManager();
  return singleton;
}