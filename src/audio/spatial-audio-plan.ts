import type { FireworkSeed } from "../render/events/festival-atmosphere-plan";

export interface ListenerPoint { x: number; z: number; }
export interface FootstepSample {
  residentId: string;
  walking: boolean;
  velocity: number;
  /** Real animation phase from the pedestrian system; a step every π radians. */
  animationPhase: number;
  position: { x: number; y: number; z: number };
}
export interface FootstepTarget {
  id: string;
  position: [number, number, number];
  distance: number;
  /** Which half-stride the walker stands on, so each footfall is its own cue. */
  step: number;
}

/** Stride phase is accumulated by distance in the pedestrian system; π is one footfall. */
export function footstepStep(phase: number): number {
  return Math.floor(phase / Math.PI);
}
export interface VendorPoint { x: number; z: number; }
export interface VendorTarget extends VendorPoint { distance: number; }
export interface FireworkSpatialCue {
  launch: [number, number, number];
  burst: [number, number, number];
  distant: [number, number, number];
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Nearest moving pedestrian, used to place a pooled footstep emitter. */
export function pickFootstepTarget(samples: readonly FootstepSample[], listener: ListenerPoint, maxDistance = 22): FootstepTarget | null {
  let best: FootstepTarget | null = null;
  for (const sample of samples) {
    if (!sample.walking || sample.velocity < 0.05) continue;
    const distance = Math.hypot(sample.position.x - listener.x, sample.position.z - listener.z);
    if (distance > maxDistance) continue;
    if (best && distance >= best.distance) continue;
    best = {
      id: sample.residentId,
      position: [sample.position.x, sample.position.y + 1.05, sample.position.z],
      distance,
      step: footstepStep(sample.animationPhase),
    };
  }
  return best;
}

/** Slower cadence as the walker gets farther away; never longer than 720 ms. */
export function footstepInterval(distance: number): number {
  return clamp(0.36 + Math.max(0, distance) * 0.012, 0.36, 0.72);
}

/** Nearest shop entrance for a wordless vendor call. */
export function pickVendorPoint(points: readonly VendorPoint[], listener: ListenerPoint, maxDistance = 42): VendorTarget | null {
  let best: VendorTarget | null = null;
  for (const point of points) {
    const distance = Math.hypot(point.x - listener.x, point.z - listener.z);
    if (distance > maxDistance) continue;
    if (best && distance >= best.distance) continue;
    best = { x: point.x, z: point.z, distance };
  }
  return best;
}

/** One spatial cue per firework: the shell leaves the bank, bursts overhead, and rolls far across the river. */
export function fireworkSpatialCue(seed: Pick<FireworkSeed, "x" | "y" | "z">): FireworkSpatialCue {
  return {
    launch: [seed.x, 2.4, seed.z],
    burst: [seed.x, seed.y, seed.z],
    distant: [seed.x, Math.max(6, seed.y * 0.82), seed.z],
  };
}

/** Two footfall variants cut from the one real stone-step recording: a short clip, never the whole 3 s bed. */
export interface FootstepCue {
  variant: "a" | "b";
  rate: number;
  durationSeconds: number;
  volume: number;
}

export function footstepCue(step: number): FootstepCue {
  const parity = Math.abs(Math.trunc(step)) % 2;
  return { variant: parity ? "b" : "a", rate: parity ? 1.04 : 0.96, durationSeconds: 0.34, volume: 0.3 };
}

/**
 * One cue per vehicle passage. A cart that stays inside 45 m must not retrigger
 * every poll; leaving 55 m or coming to rest ends the passage.
 */
export class VehiclePassageTracker {
  private readonly inside = new Set<string>();

  update(vehicleId: string, distance: number, speed: number): boolean {
    if (speed < 0.05 || distance > 55) {
      this.inside.delete(vehicleId);
      return false;
    }
    if (this.inside.has(vehicleId) || distance > 45 || speed < 0.2) return false;
    this.inside.add(vehicleId);
    return true;
  }

  retain(activeIds: ReadonlySet<string>): void {
    for (const id of [...this.inside]) if (!activeIds.has(id)) this.inside.delete(id);
  }
}

export type BoatCue = "berthing" | "rope" | "cargo";

const BERTH_STATES = new Set(["docking", "arrived"]);
const CARGO_STATES = new Set(["loading", "unloading"]);

/** Derive only the cues a real navigation-state change owns. */
export function boatCueTransition(previous: string | undefined, current: string): BoatCue[] {
  if (!previous || previous === current) return [];
  const cues: BoatCue[] = [];
  if (BERTH_STATES.has(current) && !BERTH_STATES.has(previous)) cues.push("berthing", "rope");
  if (CARGO_STATES.has(current) && !CARGO_STATES.has(previous)) cues.push("cargo");
  return cues;
}

/** A door only sounds when a walker actually stops at, or leaves, that threshold. */
export function doorCueTransition(previousWalking: boolean | undefined, walking: boolean, distance: number): "open" | "close" | null {
  if (distance > 3.2 || previousWalking === undefined) return null;
  if (previousWalking && !walking) return "open";
  if (!previousWalking && walking) return "close";
  return null;
}

export type FireworkCueKind = "launch" | "burst" | "salvo" | "distant";

export interface FireworkPlan {
  kind: FireworkCueKind;
  assetId: string;
  durationSeconds: number;
  volume: number;
}

/**
 * The visual shell is the clock. This scheduler only decides how many of those
 * cues fit the audio budget: isolated bursts play short, a cluster turns into
 * one salvo, and a far shell uses the distant recording.
 */
export class FireworkCueScheduler {
  private burstTimes: number[] = [];
  private salvoUntil = 0;
  private lastAt = Number.NEGATIVE_INFINITY;

  plan(kind: "launch" | "burst", distance: number, at: number): FireworkPlan | null {
    if (at - this.lastAt < 120) return null;
    if (kind === "launch") {
      if (at < this.salvoUntil) return null;
      this.lastAt = at;
      return { kind: "launch", assetId: "amb-firework-launch", durationSeconds: 2.2, volume: 0.48 };
    }
    if (distance > 90) {
      this.lastAt = at;
      return { kind: "distant", assetId: "amb-distant-firework", durationSeconds: 2.8, volume: 0.5 };
    }
    if (at < this.salvoUntil) return null;
    this.burstTimes = this.burstTimes.filter((time) => at - time < 900);
    this.burstTimes.push(at);
    if (this.burstTimes.length >= 3) {
      this.burstTimes = [];
      this.salvoUntil = at + 1600;
      this.lastAt = at;
      return { kind: "salvo", assetId: "amb-firework-burst", durationSeconds: 6, volume: 0.64 };
    }
    if (this.burstTimes.length === 2) {
      this.lastAt = at;
      return null;
    }
    this.lastAt = at;
    return { kind: "burst", assetId: "amb-firework-burst", durationSeconds: 3, volume: 0.62 };
  }

  reset(): void {
    this.burstTimes = [];
    this.salvoUntil = 0;
    this.lastAt = Number.NEGATIVE_INFINITY;
  }
}
