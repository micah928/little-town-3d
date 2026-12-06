import type { WorldPoint3 } from "../../world/coordinates";
import type { ActivityType } from "../schedules/activity-types";
import type { FestivalActivityKind } from "../events/festival-activity";
import type { NavigationPath, NavigationState, PathCacheStats } from "../navigation/pathfinding-types";
import type { SocialKind } from "../social/social-types";
import type { CrowdStats } from "./crowd-stats";
import type { WeatherState } from "../weather/weather-types";
import type { LifeEvent } from "../life/life-event-log";

export type PedestrianMovementState = "walking" | "standing" | "waiting";

/** Visual presets from the brief's six Northern-Song silhouettes plus two extras. */
export type CharacterPreset =
  | "resident"
  | "merchant"
  | "assistant"
  | "carpenter"
  | "boatman"
  | "porter"
  | "child"
  | "elder"
  | "scholar"
  | "monk";

export type PedestrianAgeClass = "child" | "adult" | "elder";

export const WALK_SPEEDS: Record<CharacterPreset, number> = {
  resident: 1.2,
  merchant: 1.2,
  assistant: 1.2,
  carpenter: 1.2,
  boatman: 1.2,
  porter: 0.8,
  child: 0.9,
  elder: 0.85,
  scholar: 1.15,
  monk: 1.1,
};

export const FAST_WALKER_SPEED = 1.35;

export interface PedestrianTransform {
  residentId: string;
  position: WorldPoint3;
  rotation: number;
  velocity: number;
  walking: boolean;
  animationPhase: number;
  movementState: PedestrianMovementState;
  characterPreset: CharacterPreset;
  /** Set while the resident stands in a conversation; the renderer picks a talking pose. */
  socialKind?: SocialKind;
  /** Current schedule block; the renderer maps it to one of the ordinary poses. */
  activity?: ActivityType;
  /** What a festival crowd is doing; wins over the ordinary schedule pose. */
  festivalActivity?: FestivalActivityKind;
}

/** Runtime navigation bookkeeping for one resident. Never stored in resident identity. */
export interface ResidentNavigationRuntime {
  residentId: string;
  navigationState: NavigationState;
  currentLocationId: string | null;
  destinationLocationId: string | null;
  destinationActivity?: ActivityType;
  pathId?: string;
  currentEdgeIndex: number;
  currentPointIndex: number;
  distanceOnCurrentSegment: number;
  totalDistance: number;
  travelledDistance: number;
  departedAt?: number;
  estimatedArrivalAt?: number;
  arrivedAt?: number;
  lateArrival: boolean;
  blockedReason?: string;
}

/**
 * One walker's speed arithmetic as the resident panel shows it. The four
 * factors multiply to `effectiveSpeed`; nothing here is a separate simulation
 * value, so the panel can never drift from the movement code.
 */
export interface PedestrianMotionView {
  residentId: string;
  baseSpeed: number;
  movementMultiplier: number;
  crowdFactor: number;
  weatherFactor: number;
  effectiveSpeed: number;
  walking: boolean;
}

/** UI-facing snapshot of one resident's trip. */
export interface ResidentNavigationView {
  residentId: string;
  path: NavigationPath;
  runtime: ResidentNavigationRuntime;
  progress: number;
  remainingDistance: number;
  estimatedArrivalMinute?: number;
  currentPoint: WorldPoint3;
  heading: number;
  motion?: PedestrianMotionView;
}

export interface PedestrianDoorRequest {
  buildingId: string;
  action: "open";
  source: "npc";
  atMinute: number;
  position: [number, number, number];
  residentId: string;
}

export interface PedestrianDoorMetrics {
  requests: number;
  buildings: number;
  /** Frames where the same trip was already past the door trigger. */
  suppressed: number;
  last: PedestrianDoorRequest | null;
}

export interface PedestrianSummary {
  total: number;
  moving: number;
  waiting: number;
  standing: number;
  arrived: number;
  blocked: number;
}

export function emptyPedestrianSummary(): PedestrianSummary {
  return { total: 0, moving: 0, waiting: 0, standing: 0, arrived: 0, blocked: 0 };
}

/**
 * What SimulationEngine needs from the pedestrian layer. Keeping this an
 * interface means the engine can exist before any walker does (and tests can
 * inject a fake source).
 */
export interface PedestrianSource {
  transforms(): PedestrianTransform[];
  transform(residentId: string): PedestrianTransform | undefined;
  navigationRuntime(residentId: string): ResidentNavigationRuntime | undefined;
  navigationView(residentId: string): ResidentNavigationView | undefined;
  pathFor(residentId: string): NavigationPath | undefined;
  summary(): PedestrianSummary;
  stats(): PathCacheStats;
  /** Advance by fractional simulated minutes; must tolerate large steps. */
  advance(simMinutes: number, atMinute: number): void;
  /** Crowd totals for the city panel; optional so fakes stay small. */
  crowdStats?(minuteOfDay: number, atMinute: number): CrowdStats;
  /** Busiest places people have stopped at, for the gathering list. */
  gatherings?(limit?: number): { locationId: string; count: number }[];
  socialKindOf?(residentId: string): SocialKind | undefined;
  /** Weather the walkers move through; optional so fakes stay small. */
  setWeather?(state: WeatherState | null): void;
  /** Recent visible city events, newest first. */
  lifeEvents?(limit?: number): LifeEvent[];
  /** How many NPC door requests were issued, and for how many buildings. */
  doorMetrics?(): PedestrianDoorMetrics;
}