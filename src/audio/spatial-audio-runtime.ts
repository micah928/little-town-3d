import * as THREE from "three";
import { getAudioAsset } from "./audio-manifest";
import { audioSourcePath, audioUrl } from "./AudioManager";

export type SpatialBankName = "events" | "city" | "ambience" | "building";

/** Why a spatial cue did or did not reach a voice. HTTP callers must not turn these into 2D fallbacks. */
export type SpatialPlayStatus = "played" | "queued" | "not-ready" | "pool-full" | "play-failed" | "disposed" | "unsupported";

export interface SpatialPlayOptions {
  position: [number, number, number];
  volume?: number;
  rate?: number;
  /** Stop this cue after this many seconds; a long recording can serve a short event. */
  durationSeconds?: number;
  /** 3 = nearby firework/bell/berthing, 2 = door/cargo/carriage, 1 = distant or repetitive. */
  priority?: number;
}

export interface SpatialVoiceToken {
  bank: SpatialBankName;
  voice: number;
  generation: number;
  id: string;
}

export interface SpatialPlayResult {
  status: SpatialPlayStatus;
  bank: SpatialBankName | null;
  reason: string;
  token?: SpatialVoiceToken;
  queued?: boolean;
}

export const SPATIAL_PRIORITY = { high: 3, medium: 2, low: 1 } as const;
const MAX_QUEUE = 3;
const QUEUE_MIN_PRIORITY = SPATIAL_PRIORITY.medium;
const QUEUE_TTL_MS = 2500;

interface Voice {
  sound: THREE.PositionalAudio;
  busy: boolean;
  timer: number | null;
  id: string | null;
  priority: number;
  generation: number;
  startedAt: number;
  durationSeconds: number;
  position: [number, number, number];
}

interface QueuedCue {
  id: string;
  options: SpatialPlayOptions;
  priority: number;
  queuedAt: number;
  expiresAt: number;
}

export interface SpatialBankDiagnostics {
  bus: SpatialBankName;
  voices: number;
  busy: number;
  played: number;
  dropped: number;
  queued: number;
  preempted: number;
  loaded: string[];
  panningModel: "HRTF";
  lastDropReason: string | null;
  active: { voice: number; id: string; priority: number; remainingSeconds: number | null; position: [number, number, number] }[];
  last: { id: string; position: [number, number, number]; volume: number; rate: number; priority: number } | null;
}

interface BankOptions {
  voices: number;
  refDistance: number;
  maxDistance: number;
  rolloff: number;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const priorityOf = (value: number | undefined) => clamp(Math.round(value ?? SPATIAL_PRIORITY.low), SPATIAL_PRIORITY.low, SPATIAL_PRIORITY.high);

/** A hard-capped set of positional one-shots on one bus. No source lives per pedestrian. */
export class SpatialOneShotBank {
  private readonly voices: Voice[] = [];
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly loaded: string[] = [];
  private readonly queue: QueuedCue[] = [];
  private queueTimer: number | null = null;
  private played = 0;
  private dropped = 0;
  private preempted = 0;
  private lastDropReason: string | null = null;
  private disposed = false;
  private last: SpatialBankDiagnostics["last"] = null;

  constructor(
    scene: THREE.Scene,
    listener: THREE.AudioListener,
    private readonly bus: SpatialBankName,
    options: BankOptions,
  ) {
    for (let index = 0; index < options.voices; index += 1) {
      const sound = new THREE.PositionalAudio(listener);
      sound.name = `spatial-${bus}-voice-${index}`;
      sound.panner.panningModel = "HRTF";
      sound.panner.distanceModel = "exponential";
      sound.setRefDistance(options.refDistance);
      sound.setRolloffFactor(options.rolloff);
      sound.setMaxDistance(options.maxDistance);
      sound.setLoop(false);
      sound.setVolume(0);
      scene.add(sound);
      const voice: Voice = {
        sound, busy: false, timer: null, id: null, priority: 0, generation: 0,
        startedAt: 0, durationSeconds: 0, position: [0, 0, 0],
      };
      const finish = sound.onEnded.bind(sound);
      sound.onEnded = () => {
        if (voice.timer !== null) window.clearTimeout(voice.timer);
        voice.timer = null;
        voice.busy = false;
        voice.id = null;
        voice.generation += 1;
        finish();
        this.pump();
      };
      this.voices.push(voice);
    }
  }

  async preload(ids: readonly string[], loader: THREE.AudioLoader): Promise<void> {
    // Load one recording at a time: a burst of fetches and decodes starves the
    // music element on a slow origin, and this bank is background material.
    for (const id of ids) {
      if (this.disposed) return;
      await new Promise<void>((resolve) => {
        const asset = getAudioAsset(id);
        if (!asset) { resolve(); return; }
        loader.load(audioUrl(audioSourcePath(asset)), (buffer) => {
          if (this.disposed) { resolve(); return; }
          this.buffers.set(id, buffer);
          if (!this.loaded.includes(id)) this.loaded.push(id);
          this.pump();
          resolve();
        }, undefined, () => resolve());
      });
    }
  }

  /** Play immediately, preempting only a strictly lower-priority voice. */
  play(id: string, options: SpatialPlayOptions): SpatialPlayResult {
    const result = this.attempt(id, options);
    if (result.status === "played" || result.status === "disposed" || result.status === "play-failed") return result;
    if (priorityOf(options.priority) >= QUEUE_MIN_PRIORITY && !this.disposed) {
      const queued = this.enqueue(id, options);
      if (queued) return { status: "queued", bank: this.bus, reason: result.reason, queued: true };
    }
    this.drop(result.reason);
    return result;
  }

  /** Follow a moving carriage without allocating a source per vehicle. */
  updateVoice(token: SpatialVoiceToken, position: [number, number, number]): boolean {
    if (this.disposed || token.bank !== this.bus) return false;
    const voice = this.voices[token.voice];
    if (!voice?.busy || voice.generation !== token.generation || voice.id !== token.id) return false;
    voice.position = [...position];
    voice.sound.position.set(...position);
    return true;
  }

  stopVoice(token: SpatialVoiceToken): boolean {
    if (this.disposed || token.bank !== this.bus) return false;
    const voice = this.voices[token.voice];
    if (!voice?.busy || voice.generation !== token.generation || voice.id !== token.id) return false;
    this.release(voice);
    return true;
  }

  diagnostics(): SpatialBankDiagnostics {
    const now = performance.now();
    return {
      bus: this.bus,
      voices: this.voices.length,
      busy: this.voices.filter((voice) => voice.busy).length,
      played: this.played,
      dropped: this.dropped,
      queued: this.queue.length,
      preempted: this.preempted,
      loaded: [...this.loaded],
      panningModel: "HRTF",
      lastDropReason: this.lastDropReason,
      active: this.voices.filter((voice) => voice.busy).map((voice) => ({
        voice: this.voices.indexOf(voice),
        id: voice.id ?? "unknown",
        priority: voice.priority,
        remainingSeconds: voice.durationSeconds > 0 ? Math.max(0, voice.durationSeconds - (now - voice.startedAt) / 1000) : null,
        position: [...voice.position],
      })),
      last: this.last,
    };
  }

  dispose(): void {
    this.disposed = true;
    if (this.queueTimer !== null) window.clearInterval(this.queueTimer);
    this.queueTimer = null;
    this.queue.length = 0;
    for (const voice of this.voices) {
      if (voice.timer !== null) window.clearTimeout(voice.timer);
      try { voice.sound.stop(); } catch { /* already stopped */ }
      voice.sound.disconnect();
      voice.sound.removeFromParent();
    }
    this.voices.length = 0;
    this.buffers.clear();
  }

  private attempt(id: string, options: SpatialPlayOptions): SpatialPlayResult {
    if (this.disposed) return { status: "disposed", bank: this.bus, reason: "bank-disposed" };
    const buffer = this.buffers.get(id);
    if (!buffer) return { status: "not-ready", bank: this.bus, reason: "buffer-not-loaded" };
    const priority = priorityOf(options.priority);
    let voice = this.voices.find((entry) => !entry.busy) ?? null;
    if (!voice) {
      const victim = this.voices
        .filter((entry) => entry.busy && entry.priority < priority)
        .sort((a, b) => a.priority - b.priority || a.startedAt - b.startedAt)[0];
      if (!victim) return { status: "pool-full", bank: this.bus, reason: "no-voice-at-equal-or-higher-priority" };
      this.preempted += 1;
      this.release(victim);
      this.lastDropReason = `preempted:${victim.id ?? "unknown"}`;
      voice = victim;
    }
    const volume = clamp(options.volume ?? 1, 0, 1);
    const rate = clamp(options.rate ?? 1, 0.5, 2);
    const duration = options.durationSeconds ?? 0;
    const position: [number, number, number] = [...options.position];
    voice.busy = true;
    voice.id = id;
    voice.priority = priority;
    voice.generation += 1;
    voice.startedAt = performance.now();
    voice.durationSeconds = duration;
    voice.position = position;
    voice.sound.position.set(...position);
    voice.sound.setVolume(volume);
    voice.sound.setPlaybackRate(rate);
    voice.sound.setBuffer(buffer);
    try {
      voice.sound.play();
    } catch {
      voice.busy = false;
      voice.id = null;
      voice.generation += 1;
      return { status: "play-failed", bank: this.bus, reason: "positional-play-threw" };
    }
    if (duration > 0) {
      voice.timer = window.setTimeout(() => {
        if (!voice?.busy) return;
        this.release(voice);
        this.pump();
      }, duration * 1000);
    }
    this.played += 1;
    this.last = { id, position, volume, rate, priority };
    return {
      status: "played",
      bank: this.bus,
      reason: "voice-acquired",
      token: { bank: this.bus, voice: this.voices.indexOf(voice), generation: voice.generation, id },
    };
  }

  private enqueue(id: string, options: SpatialPlayOptions): boolean {
    if (this.queue.length >= MAX_QUEUE) {
      this.lastDropReason = "queue-full";
      return false;
    }
    const priority = priorityOf(options.priority);
    const now = performance.now();
    this.queue.push({ id, options: { ...options, position: [...options.position] }, priority, queuedAt: now, expiresAt: now + QUEUE_TTL_MS });
    this.ensureQueueTimer();
    return true;
  }

  private ensureQueueTimer(): void {
    if (this.queueTimer !== null || this.disposed) return;
    this.queueTimer = window.setInterval(() => this.pump(), 60);
  }

  private pump(): void {
    if (this.disposed) return;
    const now = performance.now();
    for (let index = this.queue.length - 1; index >= 0; index -= 1) {
      if (this.queue[index].expiresAt <= now) {
        this.lastDropReason = `queue-expired:${this.queue[index].id}`;
        this.dropped += 1;
        this.queue.splice(index, 1);
      }
    }
    const ordered = [...this.queue].sort((a, b) => b.priority - a.priority || a.queuedAt - b.queuedAt);
    for (const item of ordered) {
      const bufferReady = this.buffers.has(item.id);
      if (!bufferReady) continue;
      const free = this.voices.find((voice) => !voice.busy);
      const victim = free ? null : this.voices
        .filter((voice) => voice.busy && voice.priority < item.priority)
        .sort((a, b) => a.priority - b.priority || a.startedAt - b.startedAt)[0];
      if (!free && !victim) continue;
      const index = this.queue.indexOf(item);
      if (index >= 0) this.queue.splice(index, 1);
      const result = this.attempt(item.id, item.options);
      if (result.status !== "played" && item.expiresAt > performance.now()) {
        this.queue.push(item);
      }
    }
    if (this.queue.length === 0 && this.queueTimer !== null) {
      window.clearInterval(this.queueTimer);
      this.queueTimer = null;
    }
  }

  private release(voice: Voice): void {
    if (voice.timer !== null) window.clearTimeout(voice.timer);
    voice.timer = null;
    voice.busy = false;
    voice.id = null;
    voice.priority = 0;
    voice.durationSeconds = 0;
    voice.generation += 1;
    try { voice.sound.stop(); } catch { /* already stopped */ }
    voice.sound.setVolume(0);
  }

  private drop(reason: string): void {
    this.dropped += 1;
    this.lastDropReason = reason;
  }
}

export interface SpatialLoopAssignment {
  key: string;
  position: [number, number, number];
  volume?: number;
  rate?: number;
}

export interface SpatialLoopDiagnostics {
  bus: SpatialBankName;
  assetId: string;
  voices: number;
  active: string[];
  loaded: boolean;
  panningModel: "HRTF";
}

interface LoopVoice {
  sound: THREE.PositionalAudio;
  key: string | null;
}

/** A tiny positional loop pool for one moving source (the oars). */
export class SpatialLoopBank {
  private readonly voices: LoopVoice[] = [];
  private buffer: AudioBuffer | null = null;
  private disposed = false;

  constructor(
    scene: THREE.Scene,
    listener: THREE.AudioListener,
    private readonly bus: SpatialBankName,
    private readonly assetId: string,
    options: BankOptions,
    voices = 2,
  ) {
    for (let index = 0; index < voices; index += 1) {
      const sound = new THREE.PositionalAudio(listener);
      sound.name = `spatial-${bus}-loop-${assetId}-${index}`;
      sound.panner.panningModel = "HRTF";
      sound.panner.distanceModel = "exponential";
      sound.setRefDistance(options.refDistance);
      sound.setRolloffFactor(options.rolloff);
      sound.setMaxDistance(options.maxDistance);
      sound.setLoop(true);
      sound.setVolume(0);
      scene.add(sound);
      this.voices.push({ sound, key: null });
    }
  }

  async preload(loader: THREE.AudioLoader): Promise<void> {
    const asset = getAudioAsset(this.assetId);
    if (!asset) return;
    await new Promise<void>((resolve) => {
      loader.load(audioUrl(audioSourcePath(asset)), (buffer) => {
        if (this.disposed) { resolve(); return; }
        this.buffer = buffer;
        for (const voice of this.voices) voice.sound.setBuffer(buffer);
        resolve();
      }, undefined, () => resolve());
    });
  }

  assign(assignments: readonly SpatialLoopAssignment[]): void {
    if (this.disposed || !this.buffer) return;
    const keys = new Set(assignments.map((item) => item.key));
    for (const voice of this.voices) {
      if (voice.key && !keys.has(voice.key)) {
        voice.key = null;
        try { voice.sound.stop(); } catch { /* already stopped */ }
        voice.sound.setVolume(0);
      }
    }
    for (const item of assignments) {
      let voice = this.voices.find((entry) => entry.key === item.key);
      if (!voice) voice = this.voices.find((entry) => entry.key === null);
      if (!voice) break;
      const starts = voice.key !== item.key;
      voice.key = item.key;
      voice.sound.position.set(...item.position);
      voice.sound.setVolume(clamp(item.volume ?? 1, 0, 1));
      voice.sound.setPlaybackRate(clamp(item.rate ?? 1, 0.5, 2));
      if (starts) {
        try { voice.sound.play(); } catch { voice.key = null; }
      }
    }
  }

  diagnostics(): SpatialLoopDiagnostics {
    return {
      bus: this.bus,
      assetId: this.assetId,
      voices: this.voices.length,
      active: this.voices.filter((voice) => voice.key !== null).map((voice) => voice.key as string),
      loaded: this.buffer !== null,
      panningModel: "HRTF",
    };
  }

  dispose(): void {
    this.disposed = true;
    for (const voice of this.voices) {
      try { voice.sound.stop(); } catch { /* already stopped */ }
      voice.sound.disconnect();
      voice.sound.removeFromParent();
    }
    this.voices.length = 0;
    this.buffer = null;
  }
}

type BankSet = Record<"event" | "city" | "ambience" | "building", SpatialOneShotBank>;
let activeBanks: BankSet | null = null;

export function setSpatialBanks(banks: BankSet | null): void {
  activeBanks = banks;
}

/** Routed by the asset's own bus, so a new recording needs no second registry. */
function bankFor(id: string): { name: SpatialBankName; bank: SpatialOneShotBank } | null {
  const bus = getAudioAsset(id)?.bus;
  if (bus === "events") return activeBanks ? { name: "events", bank: activeBanks.event } : null;
  if (bus === "city") return activeBanks ? { name: "city", bank: activeBanks.city } : null;
  if (bus === "building") return activeBanks ? { name: "building", bank: activeBanks.building } : null;
  if (bus === "ambience" || bus === "weather") return activeBanks ? { name: "ambience", bank: activeBanks.ambience } : null;
  return null;
}

/** Play a pool-owned one-shot. The caller decides what a non-played status means. */
export function playSpatialOneShot(id: string, options: SpatialPlayOptions): SpatialPlayResult {
  const route = bankFor(id);
  if (!route) return { status: "unsupported", bank: null, reason: "no-spatial-bank" };
  return route.bank.play(id, options);
}

/** Follow a live one-shot (a carriage) without creating a new voice. */
export function updateSpatialOneShot(token: SpatialVoiceToken, position: [number, number, number]): boolean {
  if (!activeBanks) return false;
  const bank = token.bank === "events" ? activeBanks.event : token.bank === "city" ? activeBanks.city : token.bank === "building" ? activeBanks.building : activeBanks.ambience;
  return bank.updateVoice(token, position);
}

/** Release a followed one-shot when its vehicle stops or leaves the bubble. */
export function stopSpatialOneShot(token: SpatialVoiceToken): boolean {
  if (!activeBanks) return false;
  const bank = token.bank === "events" ? activeBanks.event : token.bank === "city" ? activeBanks.city : token.bank === "building" ? activeBanks.building : activeBanks.ambience;
  return bank.stopVoice(token);
}

export function spatialBanksDebug(): Record<string, SpatialBankDiagnostics | null> {
  return {
    event: activeBanks?.event.diagnostics() ?? null,
    city: activeBanks?.city.diagnostics() ?? null,
    ambience: activeBanks?.ambience.diagnostics() ?? null,
    building: activeBanks?.building.diagnostics() ?? null,
  };
}
