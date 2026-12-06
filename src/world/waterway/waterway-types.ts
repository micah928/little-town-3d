import type { WorldPoint3 } from "../coordinates";

export type WaterwayNodeType =
  | "channel"
  | "dock"
  | "junction"
  | "waiting-zone"
  | "bridge-approach"
  | "turning-area";

export type WaterwayDirection = "forward" | "backward" | "bidirectional";

export interface WaterwayNode {
  id: string;
  position: WorldPoint3;
  type: WaterwayNodeType;
  connectedEdgeIds: string[];
}

export interface WaterwayEdge {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  points: WorldPoint3[];
  length: number;
  width: number;
  depth: number;
  direction: WaterwayDirection;
  maxVesselWidth: number;
  maxVesselLength: number;
  maxSpeed: number;
  costFactor: number;
  bridgeId?: string;
}

/** The bank a berth belongs to: the side its dock stands on. */
export type BerthWaterSide = "north" | "south";

/** Everything a boat needs in order to moor at a docking slot. */
export interface DockingBerth {
  /** Berth centre; identical to the owning slot's position. */
  position: WorldPoint3;
  /** Heading a moored hull faces (radians, 0 = +Z). */
  heading: number;
  waterSide: BerthWaterSide;
  /** Quay length the berth occupies, in metres. */
  berthLength: number;
  /** Channel width the berth needs, in metres. */
  berthWidth: number;
  /** Bow and stern mooring stations on the hull's shore side. */
  mooringPositions: WorldPoint3[];
  /** Where a boat lines up before it slides in. */
  approachPosition: WorldPoint3;
  /** Unit vector pointing from the approach standoff into the berth. */
  approachDirection: { x: number; z: number };
  waterDepth: number;
  allowedBoatTypes: string[];
  reservedBoatId: string | null;
}

export interface DockingSlot {
  id: string;
  dockId: string;
  nodeId: string;
  position: WorldPoint3;
  /** Heading a moored boat faces (radians, 0 = +Z). */
  heading: number;
  allowedBoatTypes: string[];
  depth: number;
  width: number;
  berth: DockingBerth;
}

export interface WaterwayNetwork {
  version: string;
  nodes: WaterwayNode[];
  edges: WaterwayEdge[];
  slots: DockingSlot[];
}

export interface WaterwayDiagnostics {
  nodeCount: number;
  edgeCount: number;
  slotCount: number;
  bridgeApproachCount: number;
  shallowEdgeIds: string[];
  isolatedNodeIds: string[];
  slotsOutsideWaterIds: string[];
}

export interface WaterwayAssets {
  network: WaterwayNetwork;
  diagnostics: WaterwayDiagnostics;
}
