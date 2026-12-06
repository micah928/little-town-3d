import type { WorldPoint2, WorldPoint3 } from "../coordinates";
import type { BuildingEntrance, EntranceType } from "./navigation-types";

export interface EntranceSeed {
  buildingId: string;
  position: WorldPoint3;
  direction: WorldPoint2;
  type: EntranceType;
}

export interface EntranceLink {
  entrance: BuildingEntrance;
  /** Walk node created just outside the door. */
  gateNodeId: string;
  /** Distance from the door to the nearest walk edge centre line. */
  gap: number;
}
