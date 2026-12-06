import type { WorldPoint2, WorldPoint3 } from "../coordinates";
import type { StreetClass } from "../../data/styles/northern-song/street-config";

/**
 * The pedestrian graph. It is deliberately independent from RoadNetwork: roads
 * describe vehicles and blocks, the walk network describes where a person may
 * actually stand, including quays, bridge decks, entrances and courtyards.
 */
export type WalkNodeType =
  | "intersection"
  | "street"
  | "alley"
  | "riverside"
  | "bridge"
  | "plaza"
  | "entrance"
  | "courtyard"
  | "dock";

export type WalkEdgeKind =
  | "street"
  | "alley"
  | "riverside"
  | "bridge"
  | "plaza"
  | "courtyard"
  | "entrance-connector"
  | "dock-connector";

export type WalkSurface = "stone" | "brick" | "earth" | "wood" | "boardwalk";

export interface WalkNode {
  id: string;
  position: WorldPoint3;
  type: WalkNodeType;
  /** Vertical layer: 0 is ground, 1 is a bridge deck over the water. */
  layer: number;
  connectedEdgeIds: string[];
}

export interface WalkEdge {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  /** Full walking polyline, including both endpoints. */
  points: WorldPoint3[];
  width: number;
  length: number;
  kind: WalkEdgeKind;
  surface: WalkSurface;
  accessible: boolean;
  /**
   * Multiplier applied to geometric length when costing a route. 1 is a clean
   * street; narrow lanes, bridges and connectors cost more.
   */
  costFactor: number;
  streetClass?: StreetClass;
}

export interface WalkNetwork {
  /** Changes whenever the generated graph changes; the path cache keys on it. */
  version: string;
  nodes: WalkNode[];
  edges: WalkEdge[];
}

export type EntranceType = "main" | "side" | "service" | "residential";

export interface BuildingEntrance {
  id: string;
  buildingId: string;
  position: WorldPoint3;
  /** Outward facing unit vector (x, z). */
  direction: WorldPoint2;
  connectedWalkNodeId: string;
  type: EntranceType;
}

export interface WalkNetworkDiagnostics {
  nodeCount: number;
  edgeCount: number;
  entranceCount: number;
  connectorCount: number;
  bridgeEdgeCount: number;
  riversideEdgeCount: number;
  isolatedNodeIds: string[];
  unconnectedBuildingIds: string[];
  /** Edges that cross the river without being a bridge deck. Must be empty. */
  riverCrossingEdgeIds: string[];
}

export interface NavigationAssets {
  network: WalkNetwork;
  entrances: BuildingEntrance[];
  diagnostics: WalkNetworkDiagnostics;
}
