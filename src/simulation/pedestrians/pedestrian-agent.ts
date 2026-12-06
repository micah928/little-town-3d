import type { WorldPoint3 } from "../../world/coordinates";
import type { NavigationPath } from "../navigation/pathfinding-types";
import type {
  CharacterPreset,
  PedestrianTransform,
  ResidentNavigationRuntime,
} from "./pedestrian-types";
import { PolylineCursor, type PolylineSample } from "./pedestrian-movement";
import { effectiveWalkSpeed, type PedestrianMotionConfig } from "./pedestrian-motion";

/** One walking resident: transform, trip bookkeeping and the route being walked. */
export class PedestrianAgent {
  readonly residentId: string;
  readonly preset: CharacterPreset;
  /** The preset speed, before the town-wide walking correction. */
  readonly baseSpeed: number;
  /** What the walker actually walks at: base × movement multiplier. */
  readonly speed: number;
  readonly transform: PedestrianTransform;
  readonly runtime: ResidentNavigationRuntime;
  path: NavigationPath | null = null;
  travelled = 0;
  /** Pace from the last detailed update; far walkers keep it between samples. */
  pace = 1;
  /** Last sidestep from the avoidance solve, reused between detailed updates. */
  lateral = { x: 0, z: 0 };
  lastDetailedAt = Number.NEGATIVE_INFINITY;
  private readonly cursor = new PolylineCursor();

  constructor(
    residentId: string,
    preset: CharacterPreset,
    baseSpeed: number,
    motion: PedestrianMotionConfig,
    homeLocationId: string,
    homePoint: WorldPoint3,
  ) {
    this.residentId = residentId;
    this.preset = preset;
    this.baseSpeed = baseSpeed;
    this.speed = effectiveWalkSpeed(baseSpeed, motion);
    this.transform = {
      residentId,
      position: { ...homePoint },
      rotation: 0,
      velocity: 0,
      walking: false,
      animationPhase: 0,
      movementState: "standing",
      characterPreset: preset,
    };
    this.runtime = {
      residentId,
      navigationState: "idle",
      currentLocationId: homeLocationId,
      destinationLocationId: null,
      currentEdgeIndex: 0,
      currentPointIndex: 0,
      distanceOnCurrentSegment: 0,
      totalDistance: 0,
      travelledDistance: 0,
      lateArrival: false,
    };
  }

  /** Sample the route at a walked distance, reusing the forward cursor. */
  sample(distance: number): PolylineSample {
    return this.cursor.sample(distance);
  }

  /** Start a trip; the route is already planned and time-stamped. */
  beginTrip(path: NavigationPath, atMinute: number, destinationActivity: ResidentNavigationRuntime["destinationActivity"]): void {
    this.path = path;
    this.travelled = 0;
    this.pace = 1;
    this.lateral = { x: 0, z: 0 };
    this.lastDetailedAt = Number.NEGATIVE_INFINITY;
    this.cursor.reset(path.points);
    this.runtime.navigationState = "moving";
    this.runtime.destinationLocationId = path.targetLocationId;
    this.runtime.destinationActivity = destinationActivity;
    this.runtime.pathId = path.id;
    this.runtime.totalDistance = path.totalDistance;
    this.runtime.travelledDistance = 0;
    this.runtime.currentPointIndex = 0;
    this.runtime.currentEdgeIndex = 0;
    this.runtime.departedAt = atMinute;
    this.runtime.estimatedArrivalAt = atMinute + path.estimatedTravelSeconds / 60;
    this.runtime.arrivedAt = undefined;
    this.runtime.blockedReason = undefined;
    this.transform.movementState = "walking";
  }

  finishTrip(atMinute: number): void {
    this.runtime.navigationState = "arrived";
    this.runtime.arrivedAt = atMinute;
    this.runtime.currentLocationId = this.runtime.destinationLocationId ?? this.runtime.currentLocationId;
    this.runtime.travelledDistance = this.runtime.totalDistance;
    this.transform.walking = false;
    this.transform.velocity = 0;
    this.transform.movementState = "standing";
    if (this.path) {
      const last = this.path.points[this.path.points.length - 1];
      if (last) this.transform.position = { ...last };
    }
  }

  markBlocked(reason: string, atMinute: number): void {
    this.runtime.navigationState = "blocked";
    this.runtime.blockedReason = reason;
    this.runtime.arrivedAt = undefined;
    this.runtime.estimatedArrivalAt = undefined;
    this.runtime.departedAt = atMinute;
    this.transform.walking = false;
    this.transform.velocity = 0;
    this.transform.movementState = "waiting";
  }

  standStill(): void {
    this.transform.walking = false;
    this.transform.velocity = 0;
    if (this.runtime.navigationState !== "blocked") this.transform.movementState = "standing";
  }
}
