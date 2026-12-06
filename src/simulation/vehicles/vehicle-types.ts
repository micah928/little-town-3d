import type { WorldPoint3 } from "../../world/coordinates";
import type { VehicleType } from "../../world/transport/transport-types";
import type { VehicleRoute } from "../vehicle-navigation/vehicle-route-builder";

export type VehicleMovementState =
  | "idle"
  | "loading"
  | "ready"
  | "moving"
  | "slowing"
  | "waiting"
  | "turning"
  | "unloading"
  | "blocked"
  | "arrived";

export interface VehicleEntity {
  id: string;
  type: VehicleType;
  position: WorldPoint3;
  rotation: number;
  width: number;
  length: number;
  height: number;
  speed: number;
  maxSpeed: number;
  capacity: number;
  currentLoad: number;
  routeId?: string;
  movementState: VehicleMovementState;
}

export interface VehicleRect {
  center: WorldPoint3;
  /** Axis-aligned extent used for obstacle and pedestrian tests. */
  halfLength: number;
  halfWidth: number;
  rotation: number;
}

export interface VehicleFrame {
  entity: VehicleEntity;
  route: VehicleRoute | null;
  travelledDistance: number;
  wheelAngle: number;
  crewIds: string[];
  taskId: string | null;
  blockedReason: string | null;
  waitingSince: number | null;
  /** Resolved speed ceiling along the current route, from edge restrictions. */
  speedCap: number;
}

export interface VehicleSummary {
  total: number;
  moving: number;
  waiting: number;
  loading: number;
  idle: number;
  blocked: number;
  averageSpeed: number;
  totalDistance: number;
}

export function emptyVehicleSummary(): VehicleSummary {
  return { total: 0, moving: 0, waiting: 0, loading: 0, idle: 0, blocked: 0, averageSpeed: 0, totalDistance: 0 };
}

export interface VehicleTransform {
  vehicleId: string;
  type: VehicleType;
  position: WorldPoint3;
  rotation: number;
  speed: number;
  wheelAngle: number;
  movementState: VehicleMovementState;
  load: number;
  capacity: number;
  crew: number;
  animals: number;
  hasRoute: boolean;
}
