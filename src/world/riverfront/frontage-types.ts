import type { HistoricalArchetype } from "../../data/styles/northern-song/architecture-config";

/** Which bank of the river a stretch of frontage belongs to. North is -Z. */
export type RiverBank = "north" | "south";

/**
 * What stands on a stretch of the river frontage. Only "commerce" is a
 * building; the rest are the legal openings a continuous row is allowed to have.
 */
export type FrontageKind = "commerce" | "open-space" | "dock-passage" | "bridge-plaza" | "gap";

/** The programme of one storey: retail, seating, lodging, or a civic hall. */
export type FloorUseKind =
  | "shopfront"
  | "dining"
  | "private-room"
  | "lookout"
  | "guest-room"
  | "workshop"
  | "hall"
  | "classroom"
  | "shrine";

export interface FloorUse {
  level: number;
  use: FloorUseKind;
  seats: number;
}

/** One measured stretch of the river frontage, in world X. */
export interface FrontageSegment {
  id: string;
  bank: RiverBank;
  kind: FrontageKind;
  startX: number;
  endX: number;
  length: number;
  buildingId?: string;
  parcelId?: string;
  archetype?: HistoricalArchetype;
  floors?: number;
  height?: number;
  entranceX?: number;
  /** World Z of the row this stretch belongs to, so the plan can be drawn on the ground. */
  z?: number;
  /** True for an operating business, false for a scenic shopfront shell. */
  active?: boolean;
}

/** Per-bank continuity numbers. Ratios use the length that is legally buildable. */
export interface FrontageMetrics {
  bank: RiverBank;
  availableLength: number;
  occupiedLength: number;
  activeCommercialLength: number;
  openSpaceLength: number;
  gapLength: number;
  gapCount: number;
  /** Joints under the tolerance between neighbours; measured, never a break. */
  seamLength: number;
  continuityRatio: number;
  activeCommercialRatio: number;
  segments: number;
}

export interface FrontagePlan {
  segments: FrontageSegment[];
  banks: FrontageMetrics[];
  availableLength: number;
  occupiedLength: number;
  activeCommercialLength: number;
  openSpaceLength: number;
  gapLength: number;
  gapCount: number;
  seamLength: number;
  continuityRatio: number;
  activeCommercialRatio: number;
}

/** A riverfront lot exactly as the parcel generator cut it. */
export interface FrontageRowLot {
  parcelId: string;
  startX: number;
  endX: number;
  centerZ: number;
}
