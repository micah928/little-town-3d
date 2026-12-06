import type { WorldPoint3 } from "../coordinates";

/** Land transport vehicle families. Sizes are gameplay-scale metres. */
export type VehicleType =
  | "wheelbarrow"
  | "hand_cart"
  | "mule_cart"
  | "horse_cart"
  | "ox_cart"
  | "camel_caravan"
  | "sedan_chair";

export type TransportNodeType =
  | "intersection"
  | "street"
  | "market"
  | "bridge"
  | "dock"
  | "courtyard"
  | "loading-zone";

export type TransportEdgeKind = "street" | "alley" | "riverside" | "bridge" | "plaza" | "loading-zone";

export interface TransportNode {
  id: string;
  position: WorldPoint3;
  type: TransportNodeType;
  connectedEdgeIds: string[];
}

export interface TransportEdge {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  points: WorldPoint3[];
  width: number;
  length: number;
  surface: "stone" | "earth" | "wood" | "brick";
  kind: TransportEdgeKind;
  streetClass?: string;
  bridgeId?: string;
  allowedVehicleTypes: VehicleType[];
  maxVehicleWidth: number;
  maxVehicleLength: number;
  maxSpeed: number;
  isNarrow: boolean;
  costFactor: number;
}

/** A place a vehicle can load or unload next to. */
export interface LoadingZone {
  id: string;
  nodeId: string;
  ownerId: string;
  ownerKind: "shop" | "warehouse" | "dock" | "stable";
  label: string;
  position: WorldPoint3;
}

export interface TransportNetwork {
  version: string;
  nodes: TransportNode[];
  edges: TransportEdge[];
  loadingZones: LoadingZone[];
}

export interface TransportDiagnostics {
  nodeCount: number;
  edgeCount: number;
  loadingZoneCount: number;
  bridgeEdgeCount: number;
  narrowEdgeCount: number;
  isolatedNodeIds: string[];
  waterCrossingEdgeIds: string[];
  unreachableLoadingZoneIds: string[];
}

export interface TransportAssets {
  network: TransportNetwork;
  diagnostics: TransportDiagnostics;
}

export const VEHICLE_TYPES: VehicleType[] = [
  "wheelbarrow",
  "hand_cart",
  "mule_cart",
  "horse_cart",
  "ox_cart",
  "camel_caravan",
  "sedan_chair",
];

/** Body width in metres, used for every road-width test. */
export const VEHICLE_WIDTH: Record<VehicleType, number> = {
  wheelbarrow: 0.7,
  hand_cart: 1.05,
  sedan_chair: 1.3,
  mule_cart: 1.45,
  horse_cart: 1.6,
  ox_cart: 1.9,
  camel_caravan: 2.0,
};

/** Overall length including the draught animal, used for bridge and turn tests. */
export const VEHICLE_LENGTH: Record<VehicleType, number> = {
  wheelbarrow: 1.5,
  hand_cart: 2.1,
  sedan_chair: 2.4,
  mule_cart: 3.6,
  horse_cart: 4.0,
  ox_cart: 4.4,
  camel_caravan: 7.5,
};

export const VEHICLE_LABELS: Record<VehicleType, string> = {
  wheelbarrow: "独轮车",
  hand_cart: "人力车",
  mule_cart: "驴车",
  horse_cart: "马车",
  ox_cart: "牛车",
  camel_caravan: "驼队",
  sedan_chair: "轿子",
};

export function isVehicleType(value: string): value is VehicleType {
  return (VEHICLE_TYPES as string[]).includes(value);
}
