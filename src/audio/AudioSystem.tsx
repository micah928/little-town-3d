import { useEffect, useRef, useState } from "react";
import { useSimulationStore } from "../render/store/useSimulationStore";
import { useTownStore } from "../render/store/useTownStore";
import { getAudioManager, mediaElementPlayback } from "./AudioManager";
import { getAudioListener } from "./audio-listener";
import {
  buildingAmbienceAt,
  nextMusicId,
  planAmbience,
  planBuilding,
  planCity,
  planFestivalAmbience,
  planMusic,
  planWeather,
  RiverPresence,
  sceneLabel,
  solarTermProfile,
  weatherGainFactor,
  zonesForPosition,
  type AudioZones,
} from "./audio-plan";
import { getAudioAsset } from "./audio-manifest";
import { allowsEffects, effectiveMuted, type AudioBus, type TrackOrigin } from "./audio-types";
import {
  boatCueTransition,
  FireworkCueScheduler,
  footstepCue,
  pickFootstepTarget,
  pickVendorPoint,
  VehiclePassageTracker,
} from "./spatial-audio-plan";
import {
  playSpatialOneShot,
  stopSpatialOneShot,
  updateSpatialOneShot,
  type SpatialPlayResult,
  type SpatialVoiceToken,
} from "./spatial-audio-runtime";
import { useAudioStore } from "./audio-store";
import type { AudioZone } from "./audio-types";
import type { HistoricalArchetype } from "../data/styles/northern-song/architecture-config";
import { FIREWORK_CUE_EVENT, type FireworkCueDetail } from "../render/events/firework-cue";

interface WeatherRoute {
  assetId: string | null;
  activeRoute: "element" | "spatial" | "none";
  owner: string;
  bus: AudioBus;
  spatial: boolean;
  fallback: boolean;
  reason: string;
}

interface CueOutcome {
  id: string;
  status: string;
  reason: string;
  at: number;
}

interface DoorEventDetail {
  buildingId?: string;
  action?: "open" | "close";
  position?: [number, number, number];
}

/**
 * The single audio lifecycle. It owns the snapshot subscription, the zone
 * poll, the visual firework cues and the visibility pause; the manager only
 * knows about tracks.
 */
export function AudioSystem() {
  const snapshot = useSimulationStore((state) => state.snapshot);
  const world = useTownStore((state) => state.world);
  const settings = useAudioStore((state) => state.settings);
  const running = useAudioStore((state) => state.status.running);
  const retryNonce = useAudioStore((state) => state.retryNonce);
  const [zones, setZones] = useState<AudioZones>({ ambience: "none", urban: false, civic: false });
  const [buildingArchetype, setBuildingArchetype] = useState<HistoricalArchetype | null>(null);
  const zone: AudioZone = zones.ambience !== "none" ? zones.ambience : zones.civic ? "civic" : zones.urban ? "market" : "none";
  const lastStatus = useRef("");
  const riverPresence = useRef(new RiverPresence());
  const lastFootstep = useRef(new Map<string, number>());
  const lastVendor = useRef(0);
  const lastOar = useRef(0);
  const boatStates = useRef(new Map<string, string>());
  const doorCueTimes = useRef(new Map<string, number>());
  const doorEvents = useRef({ events: 0, last: null as { buildingId: string; action: "open" | "close"; at: number } | null });
  const vehiclePassages = useRef(new VehiclePassageTracker());
  const vehicleVoices = useRef(new Map<string, SpatialVoiceToken>());
  const fireworkCues = useRef(new FireworkCueScheduler());
  const cueOutcomes = useRef<CueOutcome[]>([]);
  const weatherRoute = useRef<WeatherRoute>({ assetId: null, activeRoute: "none", owner: "none", bus: "weather", spatial: false, fallback: false, reason: "not-evaluated" });
  const pageShowTimers = useRef(new Set<number>());

  useEffect(() => {
    const manager = getAudioManager();
    // The bus taps exist for acceptance measurements: a read-only probe can attach
    // an AnalyserNode without opening a second context or touching any gain.
    type DebugApi = (() => Record<string, unknown>) & {
      busOutput: (bus: AudioBus) => GainNode | null;
      element: (bus: AudioBus) => HTMLAudioElement | null;
      weatherRoute: () => WeatherRoute;
      routes: () => WeatherRoute[];
      cueOutcomes: () => CueOutcome[];
      doorEvents: () => typeof doorEvents.current;
      vehicleVoiceMap: () => { vehicleId: string; bank: string; voice: number; generation: number; id: string }[];
      lifecycle: () => Record<string, unknown>;
    };
    const recordCue = (id: string, result: SpatialPlayResult) => {
      cueOutcomes.current.push({ id, status: result.status, reason: result.reason, at: Math.round(performance.now()) });
      if (cueOutcomes.current.length > 24) cueOutcomes.current.shift();
    };
    // Teardown must be observable through a retained debug reference: the
    // API outlives its effect, so the mount state is a small mutable record.
    const lifecycleState = { mounted: true, activeWindowListeners: 5 };
    const debugApi: DebugApi = Object.assign(() => manager.diagnostics(), {
      busOutput: (bus: AudioBus) => manager.getBusOutput(bus),
      element: (bus: AudioBus) => manager.trackElement(bus),
      weatherRoute: () => weatherRoute.current,
      routes: () => [weatherRoute.current],
      cueOutcomes: () => [...cueOutcomes.current],
      doorEvents: () => ({ ...doorEvents.current, last: doorEvents.current.last ? { ...doorEvents.current.last } : null }),
      vehicleVoiceMap: () => Array.from(vehicleVoices.current, ([vehicleId, token]) => ({ vehicleId, ...token })),
      lifecycle: () => ({
        activeWindowListeners: lifecycleState.activeWindowListeners,
        activePageShowTimers: pageShowTimers.current.size,
        activeCueOutcomes: cueOutcomes.current.length,
        activeVehicleVoices: vehicleVoices.current.size,
        mounted: lifecycleState.mounted,
      }),
    });
    (window as unknown as { __ltAudioDebug?: DebugApi }).__ltAudioDebug = debugApi;
    const offError = manager.onError((message) => useAudioStore.getState().setError(message));
    const onIntent = (event: Event) => {
      const choice = (event as CustomEvent<string>).detail;
      if (choice === "sound" || choice === "muted") void useAudioStore.getState().startFromGesture(choice);
    };
    const onFirework = (event: Event) => {
      const detail = (event as CustomEvent<FireworkCueDetail>).detail;
      if (!detail || !useAudioStore.getState().status.running) return;
      if (!allowsEffects(useAudioStore.getState().settings)) return;
      const listener = getAudioListener();
      const distance = Math.hypot(detail.position[0] - listener.x, detail.position[2] - listener.z);
      const plan = fireworkCues.current.plan(detail.kind, distance, performance.now());
      if (!plan) return;
      const result = playSpatialOneShot(plan.assetId, {
        position: detail.position,
        volume: plan.volume,
        durationSeconds: plan.durationSeconds,
        priority: distance <= 90 ? 3 : 1,
      });
      recordCue(plan.assetId, result);
      // A missing spatial bank is only a genuine file:// limitation. Under HTTP a
      // saturated pool must stay spatial instead of silently becoming a 2D effect.
      if (result.status === "unsupported" && mediaElementPlayback()) {
        void getAudioManager().playEffect(plan.assetId, plan.volume, "events", false, plan.durationSeconds);
      }
    };
    window.addEventListener("lt-audio-intent", onIntent);
    window.addEventListener(FIREWORK_CUE_EVENT, onFirework);
    const initial = window.__ltAudioIntent;
    if (initial === "sound" || initial === "muted") void useAudioStore.getState().startFromGesture(initial);
    const onVisibility = () => {
      if (document.hidden) void manager.suspendForVisibility();
      else void manager.resumeFromVisibility();
    };
    const onPageHide = (event: PageTransitionEvent) => manager.handlePageHide(event.persisted);
    const onPageShow = (event: PageTransitionEvent) => {
      manager.handlePageShow(event.persisted);
      // resumeFromVisibility is asynchronous; one short settlement read keeps
      // store.status.running truthful so the scene layer can rebuild after BFCache.
      const timer = window.setTimeout(() => {
        pageShowTimers.current.delete(timer);
        useAudioStore.getState().applyStatus({ running: manager.isRunning(), contextState: manager.contextState() });
      }, 300);
      pageShowTimers.current.add(timer);
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      offError();
      window.removeEventListener("lt-audio-intent", onIntent);
      window.removeEventListener(FIREWORK_CUE_EVENT, onFirework);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      for (const timer of pageShowTimers.current) window.clearTimeout(timer);
      pageShowTimers.current.clear();
      lifecycleState.mounted = false;
      lifecycleState.activeWindowListeners = 0;
      // Release scene-owned elements on unmount, but keep the shared AudioContext
      // alive for a deliberate remount.
      void manager.stopAll(0.05);
      delete (window as unknown as { __ltAudioDebug?: DebugApi }).__ltAudioDebug;
    };
  }, []);

  useEffect(() => {
    getAudioManager().applySettings(settings);
  }, [settings]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const listener = getAudioListener();
      const next = zonesForPosition(world, listener.x, listener.z);
      setZones((current) => (current.ambience === next.ambience && current.urban === next.urban && current.civic === next.civic ? current : next));
      const near = buildingAmbienceAt(world, listener.x, listener.z);
      setBuildingArchetype((current) => (current === (near?.archetype ?? null) ? current : (near?.archetype ?? null)));
    }, 700);
    return () => window.clearInterval(timer);
  }, [world]);

  useEffect(() => {
    if (!running) return;
    // Muting is a gain change, not a teardown: entries stay alive so restoring
    // the sound never rebuilds an element or restarts the track from zero.
    if (effectiveMuted(settings)) return;
    const manager = getAudioManager();
    const minute = snapshot?.time.minuteOfDay ?? 10 * 60;
    const festivalId = snapshot?.calendar?.activeFestivals?.[0]?.id ?? null;
    const season = snapshot?.almanac?.season ?? snapshot?.calendar?.date.season ?? null;
    const sun = snapshot?.almanac?.sun ?? null;
    const weatherType = snapshot?.weather?.type;
    const term = snapshot?.almanac?.term ?? null;
    const termProfile = solarTermProfile(term);
    // One route owns the four world buses: real 3D emitters over http(s), and
    // the element fallback under file://. The 2D beds never double the 3D layer.
    const spatialRoute = !mediaElementPlayback();
    // Hysteresis keeps the river cue from flickering as the camera crosses the bank.
    const onRiver = riverPresence.current.update(zones.ambience === "river", Date.now());
    const musicZones: AudioZones = { ...zones, ambience: onRiver ? "river" : zones.ambience === "river" ? "none" : zones.ambience };
    const context = { festivalId, season, weather: weatherType, sun, zones: musicZones };
    const music = planMusic(settings, minute, context);
    const ambience = planAmbience(settings, musicZones.ambience, weatherType);
    const weather = planWeather(settings, weatherType);
    const city = planCity(settings, zones.urban, weatherType);
    const building = planBuilding(settings, buildingArchetype);
    const festival = planFestivalAmbience(settings, festivalId);
    // A clear breeze is owned by the forest emitter under HTTP. The global 2D
    // weather element is then suppressed so one asset never runs twice; every
    // other weather bed keeps its single 2D route.
    const breezeOnlySpatial = spatialRoute && weather.id === "amb-light-breeze";
    const weather2d = breezeOnlySpatial ? null : weather.id;
    weatherRoute.current = {
      assetId: weather.id,
      activeRoute: weather2d ? "element" : weather.id ? "spatial" : "none",
      owner: weather2d ? "weather-2d" : weather.id ? "forest" : "none",
      bus: "weather",
      spatial: Boolean(weather.id && !weather2d),
      fallback: false,
      reason: weather2d ? (spatialRoute ? "non-breeze-weather-element" : "file-protocol-element") : weather.id ? "clear-breeze-forest-3d-only" : "no-weather",
    };
    manager.setAmbienceDamping(weatherGainFactor(weatherType) * termProfile.ambienceGain);
    const world2d = (id: string | null) => (spatialRoute ? null : id);
    void manager.play("bgm", music.id, music.fadeSeconds);
    void manager.play("ambience", world2d(ambience.id), ambience.fadeSeconds);
    void manager.play("weather", weather2d, weather.fadeSeconds);
    void manager.play("city", world2d(city.id), city.fadeSeconds);
    void manager.play("building", world2d(building.id), building.fadeSeconds);
    void manager.play("events", world2d(festival.id), festival.fadeSeconds);
    const next = nextMusicId(settings, minute, context);
    manager.preloadWhenBaseReady(next);
    const track = music.id ? getAudioAsset(music.id) : null;
    const trackOrigin: TrackOrigin = !music.id ? "none" : (music.origin ?? (settings.mode === "manual" ? "manual" : "auto"));
    const signature = `${music.id ?? "none"}|${music.reason}|${ambience.id ?? "none"}|${ambience.reason}|${weather2d ?? "none"}|${weather.reason}|${city.id ?? "none"}|${city.reason}|${building.id ?? "none"}|${building.reason}|${festival.id ?? "none"}|${zone}|${spatialRoute}|${term ?? "none"}|${manager.contextState()}`;
    if (signature !== lastStatus.current) {
      lastStatus.current = signature;
      useAudioStore.getState().applyStatus({
        musicId: music.id,
        trackTitle: track?.title ?? null,
        trackCategory: track?.category ?? null,
        trackOrigin,
        scene: `${sceneLabel(minute, sun)} · ${termProfile.label}`,
        routeMode: spatialRoute ? "spatial" : "element",
        solarTerm: term,
        termNote: termProfile.note,
        ambienceId: spatialRoute ? null : ambience.id,
        cityId: spatialRoute ? null : city.id,
        buildingId: spatialRoute ? null : building.id,
        weatherId: weather2d,
        festivalId: spatialRoute ? null : festival.id,
        reason: spatialRoute
          ? `${music.reason} / 环境、市声、建筑、节庆由 3D 定位声源播放${breezeOnlySpatial ? " / 晴风只由林间 3D 声源" : ""} / ${termProfile.note}`
          : `${music.reason} / ${ambience.reason} / ${weather.reason} / ${city.reason} / ${building.reason}`,
        zone,
        contextState: manager.contextState(),
        // `running` is the user-level intent, not a snapshot of a context that
        // may be briefly suspended by the browser; writing isRunning() here
        // would tear down the spatial layer on every transient suspend.
        running,
      });
    }
  }, [running, settings, snapshot, zones, buildingArchetype, retryNonce]);

  useEffect(() => {
    if (!running) return;
    const manager = getAudioManager();
    const pending = new Set<number>();
    const vendorPoints = world.buildings
      .filter((building) => building.type === "shop")
      .map((building) => ({ x: building.entrance.x, z: building.entrance.z }));
    const schedule = (delay: number, run: () => void) => {
      const id = window.setTimeout(() => {
        pending.delete(id);
        run();
      }, delay);
      pending.add(id);
    };
    const recordCue = (id: string, result: SpatialPlayResult) => {
      cueOutcomes.current.push({ id, status: result.status, reason: result.reason, at: Math.round(performance.now()) });
      if (cueOutcomes.current.length > 24) cueOutcomes.current.shift();
    };
    const cueAt = (
      id: string,
      position: [number, number, number],
      volume: number,
      seconds: number,
      bus: AudioBus,
      options: { rate?: number; priority?: number } = {},
    ) => {
      const result = playSpatialOneShot(id, {
        position,
        volume,
        durationSeconds: seconds,
        rate: options.rate,
        priority: options.priority,
      });
      recordCue(id, result);
      // Only a missing bank under file:// is a legitimate element fallback.
      // pool-full / not-ready / play-failed remain spatial decisions under HTTP.
      if (result.status === "unsupported" && mediaElementPlayback()) {
        void manager.playEffect(id, volume, bus, false, seconds);
      }
      return result;
    };
    // The door leaf in TraditionalBuildingRenderer is the producer: clicking a
    // real door swings it and emits this event. A walker stopping never infers
    // a door, so the wooden-door asset cannot fire from ordinary pedestrian idle.
    const onDoorEvent = (event: Event) => {
      const detail = (event as CustomEvent<DoorEventDetail>).detail;
      if (!detail?.buildingId || !detail.action) return;
      if (!allowsEffects(useAudioStore.getState().settings)) return;
      const building = world.buildings.find((entry) => entry.id === detail.buildingId);
      if (!building) return;
      const listener = getAudioListener();
      const position = detail.position ?? [building.entrance.x, 1.6, building.entrance.z];
      const distance = Math.hypot(position[0] - listener.x, position[2] - listener.z);
      if (distance > 30) return;
      const now = performance.now();
      const last = doorCueTimes.current.get(building.id) ?? 0;
      if (now - last < 1500) return;
      doorCueTimes.current.set(building.id, now);
      doorEvents.current.events += 1;
      doorEvents.current.last = { buildingId: building.id, action: detail.action, at: Math.round(now) };
      cueAt("amb-wooden-door", [position[0], 1.6, position[2]], 0.28, 1.2, "city", { priority: 2 });
    };
    window.addEventListener("lt-door-event", onDoorEvent);
    const timer = window.setInterval(() => {
      const now = performance.now();
      if (!allowsEffects(useAudioStore.getState().settings)) return;
      const engine = useSimulationStore.getState().simulation?.engine;
      if (!engine) return;
      const listener = getAudioListener();
      const spatial = !mediaElementPlayback();
      const transforms = engine.pedestrianTransforms();
      const target = pickFootstepTarget(transforms, listener, 22);
      if (target) {
        const previous = lastFootstep.current.get(target.id);
        if (previous !== target.step) {
          const cue = footstepCue(target.step);
          cueAt("amb-stone-footsteps", target.position, cue.volume, cue.durationSeconds, "city", { rate: cue.rate, priority: 1 });
          lastFootstep.current.set(target.id, target.step);
        }
      }
      if (now >= lastVendor.current) {
        const minute = useSimulationStore.getState().snapshot?.time.minuteOfDay ?? 10 * 60;
        const point = minute >= 6 * 60 && minute <= 21 * 60 ? pickVendorPoint(vendorPoints, listener, 42) : null;
        if (point) {
          cueAt("amb-stall-utensils", [point.x, 1.9, point.z], 0.3, 4, "city", { priority: 1 });
          lastVendor.current = now + 20_000;
        } else {
          lastVendor.current = now + 4_000;
        }
      }
      const boats = engine.boatTransforms();
      for (const boat of boats) {
        const previous = boatStates.current.get(boat.boatId);
        const cues = boatCueTransition(previous, boat.navigationState);
        const position: [number, number, number] = [boat.position.x, 1.1, boat.position.z];
        for (const cue of cues) {
          if (cue === "berthing") cueAt("amb-boat-berthing", position, 0.34, 2.6, "ambience", { priority: 3 });
          if (cue === "rope") schedule(500, () => cueAt("amb-dock-rope", position, 0.3, 2.6, "ambience", { priority: 2 }));
          if (cue === "cargo") schedule(1100, () => cueAt("amb-cargo-handling", position, 0.3, 4, "city", { priority: 2 }));
        }
        boatStates.current.set(boat.boatId, boat.navigationState);
      }
      if (!spatial && now >= lastOar.current) {
        let nearest: { x: number; z: number; speed: number; distance: number } | null = null;
        for (const boat of boats) {
          if (!boat.hasRoute || boat.speed < 0.15) continue;
          const distance = Math.hypot(boat.position.x - listener.x, boat.position.z - listener.z);
          if (distance > 55) continue;
          if (nearest && distance >= nearest.distance) continue;
          nearest = { x: boat.position.x, z: boat.position.z, speed: boat.speed, distance };
        }
        if (nearest) {
          cueAt("amb-boat-oar", [nearest.x, 0.9, nearest.z], 0.3, 6, "ambience", { priority: 1 });
          lastOar.current = now + 9_000;
        }
      }
      // A carriage is followed by token while it is audible: one voice, position
      // refreshed every tick, released on stop or beyond 55 m.
      const vehicles = engine.vehicleTransforms();
      const vehicleIds = new Set(vehicles.map((vehicle) => vehicle.vehicleId));
      for (const [vehicleId, token] of vehicleVoices.current) {
        if (!vehicleIds.has(vehicleId)) {
          stopSpatialOneShot(token);
          vehicleVoices.current.delete(vehicleId);
        }
      }
      for (const vehicle of vehicles) {
        const position: [number, number, number] = [vehicle.position.x, 1, vehicle.position.z];
        const distance = Math.hypot(vehicle.position.x - listener.x, vehicle.position.z - listener.z);
        const active = vehicleVoices.current.get(vehicle.vehicleId);
        if (active) {
          if (vehicle.speed < 0.05 || distance > 55 || !updateSpatialOneShot(active, position)) {
            stopSpatialOneShot(active);
            vehicleVoices.current.delete(vehicle.vehicleId);
          }
        }
        if (!vehicleVoices.current.has(vehicle.vehicleId) && vehiclePassages.current.update(vehicle.vehicleId, distance, vehicle.speed)) {
          // A queued result has no token, so a queued carriage would later play at a
          // stale position. Keep moving carriages out of the positional queue and
          // drop them under saturation instead of freezing the sound in place.
          const result = playSpatialOneShot("amb-horse-carriage", { position, volume: 0.36, durationSeconds: 5.5, priority: 1 });
          recordCue("amb-horse-carriage", result);
          if (result.status === "played" && result.token) vehicleVoices.current.set(vehicle.vehicleId, result.token);
          if (result.status === "unsupported" && !spatial) {
            void manager.playEffect("amb-horse-carriage", 0.36, "city", false, 5.5);
          }
        }
      }
      vehiclePassages.current.retain(vehicleIds);
    }, 260);
    return () => {
      window.removeEventListener("lt-door-event", onDoorEvent);
      window.clearInterval(timer);
      for (const id of pending) window.clearTimeout(id);
      pending.clear();
      for (const token of vehicleVoices.current.values()) stopSpatialOneShot(token);
      vehicleVoices.current.clear();
    };
  }, [running, world]);

  return null;
}
