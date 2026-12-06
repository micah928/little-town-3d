import * as THREE from "three";
import { getAudioAsset } from "./audio-manifest";
import { audioSourcePath, audioUrl } from "./AudioManager";
import type { TownWorld } from "../world/types";

export type DynamicBuildingState = "idle" | "not-ready" | "entering" | "playing" | "fading-out" | "play-failed";

export interface DynamicBuildingSpec {
  buildingId: string;
  archetype: string;
  assetId: string;
  position: [number, number, number];
  volume: number;
  refDistance: number;
  maxDistance: number;
  rolloff: number;
}

interface BuildingBed {
  assetId: string;
  y: number;
  volume: number;
  refDistance: number;
  maxDistance: number;
  rolloff: number;
}

/** Interior beds only; the temple bell is a scheduled event emitter, never a loop. */
const BUILDING_BEDS: Record<string, BuildingBed> = {
  restaurant: { assetId: "amb-tavern-glasses", y: 2.6, volume: 0.5, refDistance: 6, maxDistance: 26, rolloff: 1.04 },
  teahouse: { assetId: "amb-teahouse-brewing", y: 2.4, volume: 0.5, refDistance: 6, maxDistance: 26, rolloff: 1.04 },
  school: { assetId: "amb-school-study", y: 3.2, volume: 0.45, refDistance: 7, maxDistance: 32, rolloff: 1.04 },
  "courtyard-mansion": { assetId: "amb-courtyard", y: 2.2, volume: 0.38, refDistance: 7, maxDistance: 28, rolloff: 1.04 },
};

/** Real building ids, not a single archetype representative. The dedicated base sources stay excluded. */
export function dynamicBuildingSpecs(world: TownWorld, excludedBuildingIds: ReadonlySet<string>): DynamicBuildingSpec[] {
  const specs: DynamicBuildingSpec[] = [];
  for (const building of world.buildings) {
    if (excludedBuildingIds.has(building.id)) continue;
    const archetype = building.historical?.archetype;
    const bed = archetype ? BUILDING_BEDS[archetype] : undefined;
    if (!bed) continue;
    specs.push({
      buildingId: building.id,
      archetype: archetype ?? "unknown",
      assetId: bed.assetId,
      position: [building.position.x, bed.y, building.position.z],
      volume: bed.volume,
      refDistance: bed.refDistance,
      maxDistance: bed.maxDistance,
      rolloff: bed.rolloff,
    });
  }
  return specs;
}

interface Slot {
  sound: THREE.PositionalAudio;
  buildingId: string | null;
  assetId: string | null;
  state: DynamicBuildingState;
  gain: number;
  target: number;
  distance: number;
  position: [number, number, number];
}

interface PoolOptions {
  slots?: number;
  fadeSeconds?: number;
}

const distanceTo = (point: [number, number, number], listener: THREE.Vector3) => Math.hypot(point[0] - listener.x, point[1] - listener.y, point[2] - listener.z);

/**
 * A bounded positional pool for the town's many interiors. Buildings share one
 * decoded buffer per asset, slot acquisition is nearest-first, and a source fades
 * out before its slot is reused. No per-building permanent player.
 */
export class DynamicBuildingAudioPool {
  private readonly slots: Slot[] = [];
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly loaded: string[] = [];
  private readonly pending = new Map<string, Promise<void>>();
  private readonly failedAssets = new Set<string>();
  private readonly fadeSeconds: number;
  private lastUpdate = performance.now();
  private lastListener = new THREE.Vector3();
  private lastReason: string | null = null;
  private disposed = false;

  constructor(
    scene: THREE.Scene,
    listener: THREE.AudioListener,
    private readonly specs: readonly DynamicBuildingSpec[],
    private readonly loader: THREE.AudioLoader,
    options: PoolOptions = {},
  ) {
    const slotCount = Math.max(1, Math.round(options.slots ?? 4));
    this.fadeSeconds = Math.max(0.12, options.fadeSeconds ?? 0.6);
    for (let index = 0; index < slotCount; index += 1) {
      const sound = new THREE.PositionalAudio(listener);
      sound.name = `spatial-building-slot-${index}`;
      sound.panner.panningModel = "HRTF";
      sound.panner.distanceModel = "exponential";
      sound.setRefDistance(6);
      sound.setRolloffFactor(1.04);
      sound.setMaxDistance(40);
      sound.setLoop(true);
      sound.setVolume(0);
      scene.add(sound);
      this.slots.push({
        sound, buildingId: null, assetId: null, state: "idle", gain: 0, target: 0,
        distance: 0, position: [0, 0, 0],
      });
    }
    void this.preload();
  }

  private async preload(): Promise<void> {
    const assets = new Set(this.specs.map((spec) => spec.assetId));
    // Keep this pool off the foreground media element's connections.
    for (const assetId of assets) {
      if (this.disposed) return;
      await this.load(assetId);
    }
  }

  private load(assetId: string): Promise<void> {
    const existing = this.pending.get(assetId);
    if (existing) return existing;
    const task = new Promise<void>((resolve) => {
      this.loader.load(this.urlFor(assetId), (buffer) => {
        if (!this.disposed) {
          this.buffers.set(assetId, buffer);
          if (!this.loaded.includes(assetId)) this.loaded.push(assetId);
        }
        resolve();
      }, undefined, () => {
        if (!this.disposed) {
          this.failedAssets.add(assetId);
          this.lastReason = `load-failed:${assetId}`;
        }
        resolve();
      });
    });
    this.pending.set(assetId, task);
    return task;
  }

  private urlFor(assetId: string): string {
    const asset = getAudioAsset(assetId);
    if (!asset) return `${import.meta.env.BASE_URL}audio/${assetId}.ogg`;
    return audioUrl(audioSourcePath(asset));
  }

  /** Called by the owning scene about four times a second, never per frame. */
  update(listenerPosition: THREE.Vector3 | [number, number, number], now = performance.now()): void {
    if (this.disposed) return;
    const point = Array.isArray(listenerPosition)
      ? new THREE.Vector3(listenerPosition[0], listenerPosition[1], listenerPosition[2])
      : listenerPosition;
    this.lastListener.copy(point);
    const delta = Math.min(0.35, Math.max(0, (now - this.lastUpdate) / 1000));
    this.lastUpdate = now;

    const activeIds = new Set(this.slots.filter((slot) => slot.buildingId !== null && slot.target > 0).map((slot) => slot.buildingId as string));
    const candidates = this.specs
      .map((spec) => ({ spec, distance: distanceTo(spec.position, point), active: activeIds.has(spec.buildingId) }))
      .filter((entry) => !this.failedAssets.has(entry.spec.assetId))
      .filter((entry) => entry.active ? entry.distance <= entry.spec.maxDistance : entry.distance <= entry.spec.maxDistance * 0.92)
      .sort((a, b) => a.distance - b.distance);
    const desired = candidates.slice(0, this.slots.length);

    for (const slot of this.slots) {
      if (slot.buildingId && !desired.some((entry) => entry.spec.buildingId === slot.buildingId) && slot.target > 0) {
        slot.target = 0;
        slot.state = "fading-out";
      }
    }

    for (const entry of desired) {
      let slot = this.slots.find((candidate) => candidate.buildingId === entry.spec.buildingId);
      if (!slot) {
        slot = this.slots.find((candidate) => candidate.buildingId === null);
        if (!slot) {
          slot = this.slots
            .filter((candidate) => candidate.target === 0 || candidate.state === "fading-out")
            .sort((a, b) => a.gain - b.gain)[0];
        }
        if (!slot) continue;
        this.assign(slot, entry.spec);
      }
      slot.distance = entry.distance;
      slot.position = [...entry.spec.position];
      slot.sound.position.set(...slot.position);
      if (slot.buildingId === entry.spec.buildingId && slot.assetId === entry.spec.assetId) {
        slot.target = 1;
        if (slot.state !== "play-failed") slot.state = slot.gain > 0 ? "playing" : "entering";
      }
    }

    for (const slot of this.slots) {
      if (slot.buildingId === null) continue;
      const spec = this.specs.find((entry) => entry.buildingId === slot.buildingId);
      if (!spec) continue;
      const step = delta / this.fadeSeconds;
      slot.gain = slot.target > 0 ? Math.min(1, slot.gain + step) : Math.max(0, slot.gain - step);
      if (slot.state !== "not-ready" && slot.state !== "play-failed") {
        slot.state = slot.target === 0 && slot.gain <= 0 ? "fading-out" : slot.gain >= 0.98 ? "playing" : slot.target > 0 ? "entering" : "fading-out";
      }
      if (slot.gain <= 0 && slot.target === 0) {
        this.release(slot);
        continue;
      }
      if (slot.state === "not-ready" || slot.state === "play-failed") continue;
      slot.sound.setVolume(spec.volume * slot.gain);
    }
  }

  private assign(slot: Slot, spec: DynamicBuildingSpec): void {
    this.release(slot);
    slot.buildingId = spec.buildingId;
    slot.assetId = spec.assetId;
    slot.gain = 0;
    slot.target = 1;
    slot.distance = 0;
    slot.position = [...spec.position];
    slot.sound.position.set(...spec.position);
    slot.sound.setRefDistance(spec.refDistance);
    slot.sound.setRolloffFactor(spec.rolloff);
    slot.sound.setMaxDistance(spec.maxDistance);
    slot.sound.setVolume(0);
    const buffer = this.buffers.get(spec.assetId);
    if (!buffer) {
      slot.state = "not-ready";
      this.lastReason = `buffer-not-ready:${spec.assetId}`;
      void this.load(spec.assetId).then(() => {
        if (this.disposed || slot.buildingId !== spec.buildingId) return;
        this.start(slot, spec);
      });
      return;
    }
    this.start(slot, spec);
  }

  private start(slot: Slot, spec: DynamicBuildingSpec): void {
    const buffer = this.buffers.get(spec.assetId);
    if (!buffer) { slot.state = "not-ready"; return; }
    slot.sound.setBuffer(buffer);
    try {
      slot.sound.play();
      slot.state = "entering";
      slot.sound.setVolume(0);
    } catch {
      slot.state = "play-failed";
      this.lastReason = `play-failed:${spec.buildingId}`;
    }
  }

  private release(slot: Slot): void {
    try { slot.sound.stop(); } catch { /* already stopped */ }
    slot.sound.setVolume(0);
    slot.buildingId = null;
    slot.assetId = null;
    slot.gain = 0;
    slot.target = 0;
    slot.distance = 0;
    slot.state = "idle";
  }

  diagnostics() {
    return {
      slots: this.slots.length,
      active: this.slots.filter((slot) => slot.state === "playing" || slot.state === "entering").length,
      fading: this.slots.filter((slot) => slot.state === "fading-out").length,
      candidates: this.specs.length,
      buffers: this.buffers.size,
      loaded: [...this.loaded],
      lastReason: this.lastReason,
      panningModel: "HRTF" as const,
      lastListener: this.lastListener.toArray() as [number, number, number],
      voices: this.slots.map((slot, index) => ({
        slot: index,
        buildingId: slot.buildingId,
        assetId: slot.assetId,
        state: slot.state,
        gain: Number(slot.gain.toFixed(2)),
        distance: Number(slot.distance.toFixed(1)),
        position: slot.position,
        sourceType: slot.sound.sourceType,
      })),
    };
  }

  dispose(): void {
    this.disposed = true;
    for (const slot of this.slots) {
      this.release(slot);
      slot.sound.disconnect();
      slot.sound.removeFromParent();
    }
    this.slots.length = 0;
    this.buffers.clear();
    this.pending.clear();
  }
}
