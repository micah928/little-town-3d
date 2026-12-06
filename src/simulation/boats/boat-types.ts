import type { WorldPoint3 } from "../../world/coordinates";
import type { BoatPreset, BoatType } from "../../world/boats/boat-presets";
import type { MastStatus } from "../bridge-navigation/mast-control";

export type BoatNavigationState =
  | "anchored"
  | "waiting"
  | "loading"
  | "ready"
  | "departing"
  | "sailing"
  | "approaching"
  | "docking"
  | "unloading"
  | "blocked"
  | "arrived";

export interface BoatEntity {
  id: string;
  type: BoatType;
  position: WorldPoint3;
  heading: number;
  length: number;
  width: number;
  draft: number;
  mastHeight: number;
  currentSpeed: number;
  maxSpeed: number;
  cargoCapacity: number;
  currentCargo: number;
  navigationState: BoatNavigationState;
}

export interface BoatRoute {
  id: string;
  boatId: string;
  startNodeId: string;
  targetNodeId: string;
  edgeIds: string[];
  nodeIds: string[];
  points: WorldPoint3[];
  totalDistance: number;
  estimatedTravelSeconds: number;
}

export interface BoatFrame {
  entity: BoatEntity;
  preset: BoatPreset;
  route: BoatRoute | null;
  travelledDistance: number;
  homeSlotId: string | null;
  targetSlotId: string | null;
  taskId: string | null;
  blockedReason: string | null;
  /** Set while the crew waits for the arch to clear. */
  waitingForBridge: string | null;
  bridgePassed: string[];
  mast: MastStatus;
}

export interface BoatTransform {
  boatId: string;
  type: BoatType;
  position: WorldPoint3;
  heading: number;
  speed: number;
  mast: MastStatus;
  navigationState: BoatNavigationState;
  cargo: number;
  capacity: number;
  crew: number;
  hasRoute: boolean;
}

export interface BoatSummary {
  total: number;
  sailing: number;
  waiting: number;
  docked: number;
  unloading: number;
  blocked: number;
  averageSpeed: number;
}

export function emptyBoatSummary(): BoatSummary {
  return { total: 0, sailing: 0, waiting: 0, docked: 0, unloading: 0, blocked: 0, averageSpeed: 0 };
}
