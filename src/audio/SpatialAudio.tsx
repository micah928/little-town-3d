import { useEffect, useRef } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { getAudioAsset } from "./audio-manifest";
import { audioSourcePath, audioUrl, getAudioManager, mediaElementPlayback } from "./AudioManager";
import { useAudioStore } from "./audio-store";
import { useSimulationStore } from "../render/store/useSimulationStore";
import { useTownStore } from "../render/store/useTownStore";
import { planFestivalArea } from "../simulation/events/festival-area";
import { festivalDrums } from "./audio-plan";
import { dynamicBuildingSpecs, DynamicBuildingAudioPool } from "./dynamic-building-audio";
import { setSpatialBanks, spatialBanksDebug, SpatialLoopBank, SpatialOneShotBank, type SpatialPlayOptions } from "./spatial-audio-runtime";

interface SpatialSource {
  id: string;
  label: string;
  bus: "ambience" | "city" | "building" | "events";
  position: [number, number, number];
  asset: string;
  volume: number;
  refDistance: number;
  maxDistance: number;
  /** The business rule that mounts this emitter. */
  trigger: string;
  /** auto-loop = distance gated, scheduled-one-shot = real clock only. */
  startPolicy: "auto-loop" | "scheduled-one-shot";
  loop: boolean;
  /** True for a bell-like emitter that fires and falls silent. */
  silent?: boolean;
  /** Planned one-shot length; the temple bell is the only scheduled emitter. */
  oneShotMs?: number;
}

type GateState = "outside" | "entering" | "playing" | "fading-out" | "stopped";
interface Gate { state: GateState; gain: number; target: number; }

const FADE_IN_SECONDS = 1.2;
const FADE_OUT_SECONDS = 1.5;
const GATE_INTERVAL_MS = 250;
const ENTER_RATIO = 0.85;
const TEMPLE_BELL_KEY = "lt:temple-bell:last";

interface BellRecord { day: string; target: number; minute: number; }

function readBellRecord(): BellRecord | null {
  try {
    const raw = window.sessionStorage.getItem(TEMPLE_BELL_KEY);
    if (!raw) return null;
    const record = JSON.parse(raw) as Partial<BellRecord>;
    if (typeof record.day !== "string" || typeof record.target !== "number" || typeof record.minute !== "number") return null;
    return { day: record.day, target: record.target, minute: record.minute };
  } catch { return null; }
}

function writeBellRecord(record: BellRecord): void {
  try { window.sessionStorage.setItem(TEMPLE_BELL_KEY, JSON.stringify(record)); } catch { /* storage may be disabled */ }
}

function loopOffset(id: string, duration: number): number {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  const fraction = ((Math.abs(hash) % 997) + 1) / 998;
  return Math.min(Math.max(0.08, duration * 0.85), duration * fraction);
}

/**
 * Spatial audio layer: one listener per bus on the camera and a small set of real
 * positional emitters built from the town's own archetypes. It never creates a
 * second AudioContext and never synthesizes a substitute recording.
 */
let spatialRunId = 0;

export function SpatialAudio() {
  const { scene, camera } = useThree();
  const running = useAudioStore((state) => state.status.running);
  const world = useTownStore((state) => state.world);
  const festivalId = useSimulationStore((state) => state.snapshot?.calendar?.activeFestivals?.[0]?.id ?? null);
  const chimePlayed = useRef<string | null>(null);
  const runtimeRef = useRef<{ syncFestival: (id: string | null) => void; removeFestival: () => void } | null>(null);

  useEffect(() => {
    if (!running || !world) {
      useAudioStore.getState().applyStatus({ spatialSources: [], spatialError: null });
      return;
    }
    // file:// cannot fetch decoded buffers, so there is no HRTF path to try.
    // Report the ordinary player mode instead of a failure the browser forces.
    if (mediaElementPlayback()) {
      useAudioStore.getState().applyStatus({ spatialSources: [], spatialError: null });
      (window as unknown as { __ltSpatialDebug?: unknown }).__ltSpatialDebug = { mode: "element", disabled: "file://", sources: [], listeners: 0 };
      return;
    }
    const manager = getAudioManager();
    const context = manager.getAudioContext();
    if (!context || !manager.isRunning()) return;
    THREE.AudioContext.setContext(context);
    const loader = new THREE.AudioLoader();
    const listeners: THREE.AudioListener[] = [];
    const detachers: (() => void)[] = [];
    const sounds: THREE.PositionalAudio[] = [];
    const soundById = new Map<string, THREE.PositionalAudio>();
    const gates = new Map<string, Gate>();
    const timers = new Set<number>();
    const loadedIds = new Set<string>();
    const loadedLabels = new Map<string, string>();
    const startErrors: string[] = [];
    let disposed = false;
    let festivalSound: THREE.PositionalAudio | null = null;
    let festivalToken = 0;
    let debug: Record<string, unknown> | null = null;
    let dynamicPool: DynamicBuildingAudioPool | null = null;
    let templeSound: THREE.PositionalAudio | null = null;
    let lastClockMinute = -1;
    let lastGateAt = performance.now();

    const trackTimer = (timer: number): number => { timers.add(timer); return timer; };
    const report = () => {
      if (disposed) return;
      useAudioStore.getState().applyStatus({ spatialSources: [...loadedLabels.values()] });
      if (debug) debug.loaded = [...loadedIds];
    };

    const makeListener = (bus: "ambience" | "city" | "building" | "events") => {
      const listener = new THREE.AudioListener();
      listener.gain.disconnect();
      listener.gain.gain.value = 0.72;
      detachers.push(manager.attachToBus(listener.gain, bus));
      camera.add(listener);
      listeners.push(listener);
      return listener;
    };
    const ambienceListener = makeListener("ambience");
    const cityListener = makeListener("city");
    const buildingListener = makeListener("building");
    const eventsListener = makeListener("events");
    const listenerFor = (spec: SpatialSource) => spec.bus === "ambience" ? ambienceListener : spec.bus === "building" ? buildingListener : spec.bus === "events" ? eventsListener : cityListener;
    const listenerProbe = new THREE.Vector3();
    const listenerCenter = () => listeners[0].getWorldPosition(listenerProbe);
    const horizontalDistance = (point: THREE.Vector3, x: number, z: number) => Math.hypot(point.x - x, point.z - z);

    const bridge = world.bridges?.find((entry) => entry.landmark) ?? world.bridges?.[0] ?? null;
    const riverPoint = bridge?.center ?? world.river?.centerline[Math.floor((world.river?.centerline.length ?? 1) / 2)];
    const green = [...world.greenSpaces].sort((a, b) => b.area - a.area)[0];
    const market = [...world.blocks].filter((block) => block.zone === "commercial" || block.zone === "mixed").sort((a, b) => b.area - a.area)[0];
    const byArchetype = (archetype: string) => world.buildings.filter((building) => building.historical?.archetype === archetype);
    const riverfront = (entries: typeof world.buildings) => [...entries].sort((a, b) => Math.hypot(a.position.x - (riverPoint?.x ?? 0), a.position.z - (riverPoint?.z ?? 0)) - Math.hypot(b.position.x - (riverPoint?.x ?? 0), b.position.z - (riverPoint?.z ?? 0)));
    const tavern = riverfront(byArchetype("restaurant"))[0];
    const teahouse = riverfront(byArchetype("teahouse"))[0];
    const school = byArchetype("school")[0] ?? world.buildings.find((building) => building.type === "school");
    const temple = byArchetype("temple")[0] ?? world.buildings.find((building) => building.historical?.compound?.pagoda);
    const courtyard = byArchetype("courtyard-mansion")[0];
    const dock = world.docks?.[0];
    const area = planFestivalArea(world);

    // The ten fixed emitters; the festival bed is mounted separately so a festival
    // change never tears down the listeners, banks, or these base sources.
    const specs: SpatialSource[] = [];
    if (riverPoint) specs.push({ id: "river", label: "汴河·流水", bus: "ambience", position: [riverPoint.x, 1.8, riverPoint.z], asset: "amb-river-flow", volume: 0.46, refDistance: 12, maxDistance: 90, trigger: "河岸常驻 · 正式录音", startPolicy: "auto-loop", loop: true });
    if (bridge) specs.push({ id: "bridge", label: "虹桥·人声", bus: "city", position: [bridge.center.x, 3.2, bridge.center.z], asset: "amb-market-bed", volume: 0.18, refDistance: 9, maxDistance: 44, trigger: "虹桥桥面常驻", startPolicy: "auto-loop", loop: true });
    if (green) specs.push({ id: "forest", label: "林间·风声", bus: "ambience", position: [green.center.x, 3.4, green.center.z], asset: "amb-light-breeze", volume: 0.24, refDistance: 14, maxDistance: 82, trigger: "绿地中心常驻", startPolicy: "auto-loop", loop: true });
    if (market) specs.push({ id: "market", label: "市集·人声", bus: "city", position: [market.center.x, 2.8, market.center.z], asset: "amb-market-bed", volume: 0.26, refDistance: 9, maxDistance: 56, trigger: "商业街区中心常驻", startPolicy: "auto-loop", loop: true });
    if (tavern) specs.push({ id: "tavern", label: "河楼·杯盏", bus: "building", position: [tavern.position.x, 2.6, tavern.position.z], asset: "amb-tavern-glasses", volume: 0.5, refDistance: 6, maxDistance: 26, trigger: "酒楼·真实实体", startPolicy: "auto-loop", loop: true });
    if (teahouse) specs.push({ id: "teahouse", label: "茶坊·煮水", bus: "building", position: [teahouse.position.x, 2.4, teahouse.position.z], asset: "amb-teahouse-brewing", volume: 0.5, refDistance: 6, maxDistance: 26, trigger: "茶坊·真实实体", startPolicy: "auto-loop", loop: true });
    if (school) specs.push({ id: "school", label: "学堂·书斋", bus: "building", position: [school.position.x, 3.2, school.position.z], asset: "amb-school-study", volume: 0.45, refDistance: 7, maxDistance: 32, trigger: "学堂·室内低音量", startPolicy: "auto-loop", loop: true });
    if (temple) specs.push({ id: "temple", label: "塔院·钟声", bus: "building", position: [temple.position.x, 8.2, temple.position.z], asset: "amb-temple-bell", volume: 0.56, refDistance: 16, maxDistance: 110, trigger: "塔院·晨钟/午钟/暮钟按真实时辰敲响", startPolicy: "scheduled-one-shot", loop: false, silent: true, oneShotMs: 9980 });
    if (courtyard) specs.push({ id: "courtyard", label: "四合院·庭院", bus: "building", position: [courtyard.position.x, 2.2, courtyard.position.z], asset: "amb-courtyard", volume: 0.38, refDistance: 7, maxDistance: 28, trigger: "四合院·真实实体", startPolicy: "auto-loop", loop: true });
    if (dock) specs.push({ id: "dock", label: "码头·船体", bus: "ambience", position: [dock.position.x, 1.4, dock.position.z], asset: "amb-boat-hull", volume: 0.4, refDistance: 7, maxDistance: 38, trigger: "码头常驻", startPolicy: "auto-loop", loop: true });

    const bufferCache = new Map<string, Promise<AudioBuffer | null>>();
    const loadBuffer = (assetId: string): Promise<AudioBuffer | null> => {
      const cached = bufferCache.get(assetId);
      if (cached) return cached;
      const asset = getAudioAsset(assetId);
      if (!asset) return Promise.resolve(null);
      const url = audioUrl(audioSourcePath(asset));
      const promise = new Promise<AudioBuffer | null>((resolve) => {
        const attempt = (triesLeft: number) => loader.load(url, (buffer) => resolve(buffer), undefined, () => {
          if (disposed) { resolve(null); return; }
          if (triesLeft > 0) {
            trackTimer(window.setTimeout(() => attempt(triesLeft - 1), 1200));
            return;
          }
          resolve(null);
        });
        attempt(1);
      });
      bufferCache.set(assetId, promise);
      return promise;
    };

    for (const spec of specs) {
      const sound = new THREE.PositionalAudio(listenerFor(spec));
      sound.name = `spatial-${spec.id}`;
      sound.panner.panningModel = "HRTF";
      sound.position.set(...spec.position);
      sound.setRefDistance(spec.refDistance);
      sound.setRolloffFactor(1.08);
      sound.setDistanceModel("exponential");
      sound.setMaxDistance(spec.maxDistance);
      sound.setVolume(0);
      sound.setLoop(spec.loop);
      scene.add(sound);
      sounds.push(sound);
      soundById.set(spec.id, sound);
      if (spec.startPolicy === "auto-loop") gates.set(spec.id, { state: "outside", gain: 0, target: 0 });
      if (spec.id === "temple") templeSound = sound;
    }

    const eventBank = new SpatialOneShotBank(scene, eventsListener, "events", { voices: 8, refDistance: 22, maxDistance: 260, rolloff: 0.92 });
    const cityBank = new SpatialOneShotBank(scene, cityListener, "city", { voices: 6, refDistance: 6, maxDistance: 40, rolloff: 1.0 });
    const ambienceBank = new SpatialOneShotBank(scene, ambienceListener, "ambience", { voices: 3, refDistance: 9, maxDistance: 48, rolloff: 1.02 });
    const buildingBank = new SpatialOneShotBank(scene, buildingListener, "building", { voices: 3, refDistance: 8, maxDistance: 34, rolloff: 1.04 });
    setSpatialBanks({ event: eventBank, city: cityBank, ambience: ambienceBank, building: buildingBank });
    const oarBank = new SpatialLoopBank(scene, ambienceListener, "ambience", "amb-boat-oar", { voices: 2, refDistance: 7, maxDistance: 55, rolloff: 1.05 }, 2);

    const staticSpecs = specs.filter((spec) => spec.startPolicy === "auto-loop");
    const updateGates = () => {
      if (disposed) return;
      const now = performance.now();
      const delta = Math.min(0.5, Math.max(0, (now - lastGateAt) / 1000));
      lastGateAt = now;
      const point = listenerCenter();
      for (const spec of staticSpecs) {
        const sound = soundById.get(spec.id);
        const gate = gates.get(spec.id);
        if (!sound || !gate || !sound.buffer) continue;
        const distance = Math.hypot(sound.position.x - point.x, sound.position.y - point.y, sound.position.z - point.z);
        const enterDistance = spec.maxDistance * ENTER_RATIO;
        if (gate.state === "outside" || gate.state === "stopped") {
          if (distance <= enterDistance && context.state === "running") {
            try {
              sound.offset = loopOffset(spec.id, sound.buffer.duration);
              sound.setVolume(0);
              sound.play();
              gate.state = "entering";
              gate.gain = 0;
              gate.target = 1;
            } catch (error) {
              gate.state = "stopped";
              startErrors.push(`${spec.id}: ${(error as Error).message}`);
            }
          }
        } else if (gate.state === "entering" || gate.state === "playing") {
          if (distance > spec.maxDistance) { gate.state = "fading-out"; gate.target = 0; }
        } else if (gate.state === "fading-out" && distance <= enterDistance) {
          gate.state = "entering";
          gate.target = 1;
        }

        if (gate.state === "entering" || gate.state === "playing") {
          gate.gain = Math.min(1, gate.gain + delta / FADE_IN_SECONDS);
          if (gate.gain >= 0.98) gate.state = "playing";
          sound.setVolume(spec.volume * gate.gain);
        } else if (gate.state === "fading-out") {
          gate.gain = Math.max(0, gate.gain - delta / FADE_OUT_SECONDS);
          sound.setVolume(spec.volume * gate.gain);
          if (gate.gain <= 0) {
            try { sound.stop(); } catch { /* already stopped */ }
            sound.setVolume(0);
            gate.state = "stopped";
            gate.target = 0;
          }
        }
      }
      dynamicPool?.update(point);
    };
    trackTimer(window.setInterval(updateGates, GATE_INTERVAL_MS));

    const riverSound = soundById.get("river") ?? null;
    trackTimer(window.setInterval(() => {
      const line = world.river?.centerline;
      if (!riverSound || !line?.length) return;
      const point = listenerCenter();
      let best = line[0];
      let bestDistance = Number.POSITIVE_INFINITY;
      for (const candidate of line) {
        const distance = horizontalDistance(point, candidate.x, candidate.z);
        if (distance < bestDistance) { best = candidate; bestDistance = distance; }
      }
      riverSound.position.set(best.x, 1.8, best.z);
    }, 1000));

    trackTimer(window.setInterval(() => {
      const engine = useSimulationStore.getState().simulation?.engine;
      const boats = engine?.boatTransforms() ?? [];
      const point = listenerCenter();
      const moving = boats
        .filter((boat) => boat.speed > 0.25 && Math.hypot(boat.position.x - point.x, boat.position.z - point.z) <= 55)
        .sort((a, b) => Math.hypot(a.position.x - point.x, a.position.z - point.z) - Math.hypot(b.position.x - point.x, b.position.z - point.z))
        .slice(0, 2);
      oarBank.assign(moving.map((boat) => ({
        key: boat.boatId,
        position: [boat.position.x, 1.0, boat.position.z] as [number, number, number],
        volume: 0.34,
        rate: 0.94 + Math.min(0.12, boat.speed * 0.03),
      })));
    }, 800));

    // The canonical bell hours: sunrise, noon and sunset. No 600 ms kick, no
    // statechange restart, and no replay after a refresh that already rang.
    trackTimer(window.setInterval(() => {
      if (!templeSound?.buffer) return;
      const snapshot = useSimulationStore.getState().snapshot;
      if (!snapshot?.almanac) return;
      const minute = snapshot.time.minuteOfDay;
      const targets = [snapshot.almanac.sun.sunrise, 12 * 60, snapshot.almanac.sun.sunset];
      const day = `${snapshot.almanac.date.year}-${snapshot.almanac.date.month}-${snapshot.almanac.date.day}`;
      const dueTarget = targets.find((target) => (lastClockMinute === -1 ? minute === target : lastClockMinute < target && minute >= target)) ?? null;
      if (dueTarget === null) { lastClockMinute = minute; return; }
      if (templeSound.isPlaying) { lastClockMinute = minute; return; }
      if (context.state !== "running") { lastClockMinute = minute; return; }
      const stored = readBellRecord();
      if (stored && stored.day === day && stored.target === dueTarget) { lastClockMinute = minute; return; }
      lastClockMinute = minute;
      templeSound.setVolume(0.56);
      try {
        templeSound.play();
        writeBellRecord({ day, target: dueTarget, minute });
      } catch (error) {
        startErrors.push(`temple: ${(error as Error).message}`);
      }
    }, 3000));

    let lastWoodenFish = 0;
    trackTimer(window.setInterval(() => {
      if (!temple) return;
      const snapshot = useSimulationStore.getState().snapshot;
      const religious = (snapshot?.events?.live ?? []).some((event) => event.category === "religious")
        || (snapshot?.calendar?.activeFestivals ?? []).some((festival) => festival.category === "religious");
      if (!religious) return;
      const now = performance.now();
      if (now - lastWoodenFish < 9000) return;
      const point = listenerCenter();
      if (horizontalDistance(point, temple.position.x, temple.position.z) > 60) return;
      lastWoodenFish = now;
      buildingBank.play("amb-temple-wooden-fish", { position: [temple.position.x, 8.2, temple.position.z], volume: 0.32, rate: 1, durationSeconds: 2.4, priority: 2 });
    }, 3000));

    trackTimer(window.setInterval(() => {
      const current = useSimulationStore.getState().snapshot?.calendar?.activeFestivals?.[0]?.id ?? null;
      if (current && current !== chimePlayed.current && area?.primary) {
        chimePlayed.current = current;
        eventBank.play("amb-bells-chimes", { position: [area.primary.point.x, 4.2, area.primary.point.z], volume: 0.42, rate: 1, durationSeconds: 6, priority: 2 });
      }
    }, 2000));

    const excludedBuildingIds = new Set<string>([tavern?.id, teahouse?.id, school?.id, temple?.id, courtyard?.id].filter((id): id is string => Boolean(id)));
    const dynamicSpecs = dynamicBuildingSpecs(world, excludedBuildingIds);
    let spatialLoadsStarted = false;
    /** Everything that fetches a recording starts here, once the base BGM can sound. */
    const startSpatialLoads = (): void => {
      if (disposed || spatialLoadsStarted) return;
      spatialLoadsStarted = true;
      // One recording at a time. The old burst opened roughly 25 requests at
      // once; on GitHub Pages that starved the music element for tens of
      // seconds. The dynamic pool loads its four beds in its own sequence, so
      // the fixed emitters and the pool overlap at two requests at most.
      const runSpatialLoads = async () => {
        if (dynamicSpecs.length > 0) {
          dynamicPool = new DynamicBuildingAudioPool(scene, buildingListener, dynamicSpecs, loader, { slots: 4, fadeSeconds: 0.6 });
        }
        for (const spec of specs) {
          if (disposed) return;
          const sound = soundById.get(spec.id);
          if (!sound) continue;
          const buffer = await loadBuffer(spec.asset);
          if (disposed) return;
          if (!buffer) {
            startErrors.push(`${spec.id}: buffer-unavailable`);
            continue;
          }
          sound.setBuffer(buffer);
          loadedIds.add(spec.id);
          loadedLabels.set(spec.id, spec.label);
          if (spec.startPolicy === "auto-loop") sound.offset = loopOffset(spec.id, buffer.duration);
          report();
        }
        if (disposed) return;
        await eventBank.preload(["amb-firework-launch", "amb-firework-burst", "amb-distant-firework", "amb-festival-drums", "amb-bells-chimes"], loader);
        if (disposed) return;
        await cityBank.preload(["amb-stone-footsteps", "amb-stall-utensils", "amb-horse-carriage", "amb-cargo-handling", "amb-wooden-door"], loader);
        if (disposed) return;
        await ambienceBank.preload(["amb-boat-berthing", "amb-dock-rope"], loader);
        if (disposed) return;
        await buildingBank.preload(["amb-temple-bell", "amb-temple-wooden-fish", "amb-bells-chimes"], loader);
        if (disposed) return;
        await oarBank.preload(loader);
      };
      void runSpatialLoads();
    };

    const festivalEmitter = () => {
      if (!festivalSound) return null;
      const point = listenerCenter();
      return {
        id: "festival",
        assetId: "amb-festival-drums",
        position: festivalSound.position.toArray().map((value) => Math.round(value)),
        listenerDistance: Math.round(Math.hypot(festivalSound.position.x - point.x, festivalSound.position.z - point.z)),
        maxDistance: festivalSound.panner.maxDistance,
        playing: Boolean(festivalSound.isPlaying),
        sourceType: festivalSound.sourceType,
        bufferSeconds: festivalSound.buffer ? Math.round(festivalSound.buffer.duration) : null,
        panningModel: festivalSound.panner.panningModel,
        busOutput: manager.getBusOutput("events") !== null,
      };
    };
    const removeFestival = () => {
      festivalToken += 1;
      if (!festivalSound) return;
      try { festivalSound.stop(); } catch { /* already stopped */ }
      festivalSound.disconnect();
      festivalSound.removeFromParent();
      festivalSound = null;
    };
    const syncFestival = (id: string | null) => {
      if (disposed) return;
      removeFestival();
      if (!id || !area?.primary || !festivalDrums(id)) return;
      const token = festivalToken;
      const sound = new THREE.PositionalAudio(eventsListener);
      sound.name = "spatial-festival";
      sound.panner.panningModel = "HRTF";
      sound.position.set(area.primary.point.x, 3.2, area.primary.point.z);
      sound.setRefDistance(14);
      sound.setRolloffFactor(1.08);
      sound.setDistanceModel("exponential");
      sound.setMaxDistance(90);
      sound.setLoop(true);
      sound.setVolume(0);
      scene.add(sound);
      festivalSound = sound;
      void loadBuffer("amb-festival-drums").then((buffer) => {
        if (disposed || token !== festivalToken || !buffer || festivalSound !== sound) return;
        sound.setBuffer(buffer);
        sound.offset = loopOffset("festival", buffer.duration);
        sound.setVolume(0.34);
        try { sound.play(); } catch (error) { startErrors.push(`festival: ${(error as Error).message}`); }
      });
    };
    runtimeRef.current = { syncFestival, removeFestival };

    const sourceState = (spec: SpatialSource) => {
      const sound = soundById.get(spec.id);
      const asset = getAudioAsset(spec.asset);
      const point = listenerCenter();
      const position = sound?.position ?? new THREE.Vector3(...spec.position);
      const gate = gates.get(spec.id);
      return {
        emitterId: spec.id,
        id: spec.id,
        label: spec.label,
        bus: spec.bus,
        trigger: spec.trigger,
        assetId: spec.asset,
        assetPath: asset?.path ?? null,
        position: [position.x, position.y, position.z].map((value) => Math.round(value)),
        listenerDistance: Math.round(Math.hypot(position.x - point.x, position.z - point.z)),
        maxDistance: sound?.panner.maxDistance ?? spec.maxDistance,
        busOutput: manager.getBusOutput(spec.bus) !== null,
        panningModel: sound?.panner.panningModel ?? null,
        refDistance: sound?.panner.refDistance ?? null,
        rolloff: sound?.panner.rolloffFactor ?? null,
        loop: Boolean(sound?.loop),
        volume: sound ? Number(sound.getVolume().toFixed(2)) : null,
        playing: Boolean(sound?.isPlaying),
        sourceType: sound?.sourceType ?? null,
        hasPlaybackControl: sound?.hasPlaybackControl ?? null,
        bufferSeconds: sound?.buffer ? Math.round(sound.buffer.duration) : null,
        offset: sound ? Number(sound.offset.toFixed(2)) : null,
        state: gate?.state ?? (spec.startPolicy === "scheduled-one-shot" ? "scheduled" : "outside"),
        gain: gate ? Number(gate.gain.toFixed(2)) : null,
        startPolicy: spec.startPolicy,
      };
    };
    const baseEmitters = () => specs.map((spec) => ({
      emitterId: spec.id,
      assetId: spec.asset,
      position: (soundById.get(spec.id)?.position ?? new THREE.Vector3(...spec.position)).toArray().map((value) => Math.round(value)),
      listenerDistance: sourceState(spec).listenerDistance,
      maxDistance: soundById.get(spec.id)?.panner.maxDistance ?? spec.maxDistance,
      playing: Boolean(soundById.get(spec.id)?.isPlaying),
      sourceType: soundById.get(spec.id)?.sourceType ?? null,
      bufferSeconds: soundById.get(spec.id)?.buffer ? Math.round((soundById.get(spec.id)?.buffer as AudioBuffer).duration) : null,
      offset: soundById.get(spec.id) ? Number((soundById.get(spec.id) as THREE.PositionalAudio).offset.toFixed(2)) : null,
      panningModel: soundById.get(spec.id)?.panner.panningModel ?? null,
      busOutput: manager.getBusOutput(spec.bus) !== null,
      state: gates.get(spec.id)?.state ?? (spec.startPolicy === "scheduled-one-shot" ? "scheduled" : "outside"),
    }));

    debug = {
      mode: "positional",
      runId: (spatialRunId += 1),
      startedAt: Math.round(performance.now()),
      listenerCount: listeners.length,
      listenerParent: listeners[0]?.parent?.type ?? null,
      startErrors,
      loaded: [...loadedIds],
      context: context.state,
    };
    Object.defineProperty(debug, "listenerPosition", { enumerable: true, get: () => listenerCenter().toArray().map((value) => Math.round(value)) });
    Object.defineProperty(debug, "sources", { enumerable: true, get: () => specs.map(sourceState) });
    Object.defineProperty(debug, "pools", { enumerable: true, get: () => spatialBanksDebug() });
    Object.defineProperty(debug, "dynamicBuildings", { enumerable: true, get: () => dynamicPool?.diagnostics() ?? null });
    Object.defineProperty(debug, "routes", { enumerable: true, get: () => [...specs.map((spec) => ({
      assetId: spec.asset,
      activeRoute: gates.get(spec.id)?.state === "playing" || gates.get(spec.id)?.state === "entering" ? "spatial" : spec.startPolicy === "scheduled-one-shot" ? "scheduled" : "idle",
      owner: spec.id,
      bus: spec.bus,
      spatial: true,
      fallback: false,
      reason: spec.startPolicy === "scheduled-one-shot" ? "real-clock-only" : "distance-gated",
    })), { assetId: "amb-festival-drums", activeRoute: festivalSound?.isPlaying ? "spatial" : "idle", owner: "festival", bus: "events", spatial: true, fallback: false, reason: "festival-only" }] });
    Object.defineProperty(debug, "emitters", { enumerable: true, get: () => [...baseEmitters(), ...(festivalEmitter() ? [festivalEmitter()] : []), ...(dynamicPool?.diagnostics().voices.filter((voice) => voice.buildingId !== null).map((voice) => ({
      emitterId: `building-${voice.buildingId}`,
      assetId: voice.assetId,
      position: voice.position.map((value) => Math.round(value)),
      listenerDistance: voice.distance,
      maxDistance: null,
      playing: voice.state === "playing" || voice.state === "entering",
      sourceType: voice.sourceType,
      bufferSeconds: null,
      panningModel: "HRTF",
      busOutput: manager.getBusOutput("building") !== null,
      state: voice.state,
    })) ?? [])] });
    Object.defineProperty(debug, "festival", { enumerable: true, get: () => festivalEmitter() });
    Object.defineProperty(debug, "loops", { enumerable: true, get: () => ({
      oar: oarBank.diagnostics(),
      river: riverSound ? { playing: Boolean(riverSound.isPlaying), position: riverSound.position.toArray().map((value) => Math.round(value)) } : null,
    }) });
    Object.defineProperty(debug, "busOutputs", { enumerable: true, get: () => Object.fromEntries((["ambience", "city", "building", "events"] as const).map((bus) => [bus, manager.getBusOutput(bus) !== null])) });
    Object.defineProperty(debug, "bell", { enumerable: true, get: () => {
      const snapshot = useSimulationStore.getState().snapshot;
      return {
        lastClockMinute,
        minute: snapshot?.time.minuteOfDay ?? null,
        sunrise: snapshot?.almanac?.sun?.sunrise ?? null,
        sunset: snapshot?.almanac?.sun?.sunset ?? null,
        contextState: context.state,
        isPlaying: Boolean(templeSound?.isPlaying),
        hasBuffer: Boolean(templeSound?.buffer),
        stored: readBellRecord(),
        errors: [...startErrors],
      };
    } });
    Object.defineProperty(debug, "lifecycle", { enumerable: true, get: () => ({
      activeListeners: listeners.length,
      activeEmitters: sounds.filter((sound) => sound.isPlaying).length + (festivalSound?.isPlaying ? 1 : 0) + (dynamicPool?.diagnostics().active ?? 0),
      activeOneShotVoices: [spatialBanksDebug().event, spatialBanksDebug().city, spatialBanksDebug().ambience, spatialBanksDebug().building].reduce((sum, bank) => sum + (bank?.busy ?? 0), 0),
      activeLoopVoices: sounds.filter((sound) => sound.isPlaying).length + oarBank.diagnostics().active.length + (dynamicPool?.diagnostics().active ?? 0),
      activeTimers: timers.size,
      activeWindowListeners: 0,
      disposed,
    }) });
    Object.defineProperty(debug, "tap", { enumerable: false, value: (id: string): AnalyserNode | null => {
      const sound = id === "festival" ? festivalSound : soundById.get(id) ?? null;
      if (!sound) return null;
      const analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      sound.getOutput().connect(analyser);
      return analyser;
    } });
    Object.defineProperty(debug, "tapStereo", { enumerable: false, value: (id: string): { left: AnalyserNode; right: AnalyserNode } | null => {
      const sound = id === "festival" ? festivalSound : soundById.get(id) ?? null;
      if (!sound) return null;
      const splitter = context.createChannelSplitter(2);
      const left = context.createAnalyser();
      const right = context.createAnalyser();
      left.fftSize = 2048;
      right.fftSize = 2048;
      sound.getOutput().connect(splitter);
      splitter.connect(left, 0);
      splitter.connect(right, 1);
      return { left, right };
    } });
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).has("audio-test")) {
      Object.defineProperty(debug, "test", { enumerable: false, value: {
        // Browser-level saturation: fill the real city bank, then call the real
        // bank with a high/low priority cue. This is instrumentation, not a mock.
        fillCity: async (count = 6): Promise<Array<{ status: string; reason: string }>> => {
          await cityBank.preload(["amb-stone-footsteps"], loader);
          const out: Array<{ status: string; reason: string }> = [];
          for (let index = 0; index < count; index += 1) {
            const result = cityBank.play("amb-stone-footsteps", {
              position: listenerCenter().toArray() as [number, number, number],
              volume: 0.06,
              durationSeconds: 8,
              priority: 1,
            });
            out.push({ status: result.status, reason: result.reason });
          }
          return out;
        },
        playCity: (id: string, options: SpatialPlayOptions) => cityBank.play(id, options),
        cityDiagnostics: () => cityBank.diagnostics(),
      } });
    }
    (window as unknown as { __ltSpatialDebug?: unknown }).__ltSpatialDebug = debug;
    report();
    // A slow first load must hear the base beds finish downloading before the
    // spatial recordings compete for the same bandwidth. readyState 2 only
    // means "enough for now"; at 34 KB/s the music element still needs the
    // network, and every spatial fetch then freezes playback.
    const bgmFullyBuffered = (element: HTMLAudioElement | null): boolean => {
      if (!element || !Number.isFinite(element.duration) || element.duration <= 0 || element.buffered.length === 0) return false;
      return element.buffered.end(element.buffered.length - 1) >= element.duration - 0.75;
    };
    const startWhenBaseReady = (): void => {
      if (disposed || spatialLoadsStarted) return;
      const bgm = manager.trackElement("bgm");
      // The music is the long fetch; a short weather bed must not hold the whole
      // spatial layer hostage when its own request is queued behind the track.
      if (bgmFullyBuffered(bgm)) {
        startSpatialLoads();
        return;
      }
      trackTimer(window.setTimeout(startWhenBaseReady, 500));
    };
    startWhenBaseReady();

    return () => {
      disposed = true;
      for (const timer of timers) window.clearInterval(timer);
      timers.clear();
      removeFestival();
      dynamicPool?.dispose();
      dynamicPool = null;
      setSpatialBanks(null);
      eventBank.dispose();
      cityBank.dispose();
      ambienceBank.dispose();
      buildingBank.dispose();
      oarBank.dispose();
      for (const sound of sounds) {
        try { sound.stop(); } catch { /* already stopped */ }
        sound.disconnect();
        sound.removeFromParent();
      }
      for (const detach of detachers) detach();
      for (const listener of listeners) {
        listener.removeFromParent();
        try { listener.gain.disconnect(); } catch { /* already disconnected */ }
      }
      // Keep the teardown diagnostics truthful: arrays are cleared after their
      // nodes are released, so a retained debug reference reads zero, not four.
      listeners.length = 0;
      sounds.length = 0;
      if (runtimeRef.current) runtimeRef.current = null;
      delete (window as unknown as { __ltSpatialDebug?: unknown }).__ltSpatialDebug;
      useAudioStore.getState().applyStatus({ spatialSources: [], spatialError: null });
    };
  }, [running, world, scene, camera]);

  useEffect(() => {
    if (!running || !world) return;
    const runtime = runtimeRef.current;
    if (!runtime) return;
    runtime.syncFestival(festivalId);
    return () => runtime.removeFestival();
  }, [running, world, festivalId, scene, camera]);

  return null;
}
