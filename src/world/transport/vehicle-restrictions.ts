import {
  VEHICLE_LENGTH,
  VEHICLE_TYPES,
  VEHICLE_WIDTH,
  type TransportEdgeKind,
  type VehicleType,
} from "./transport-types";

/** Width reserved for pedestrians on a shared street. */
const PEDESTRIAN_SHARE = 1.4;
/** Bridge decks keep a wider margin because of kerbs and railings. */
const BRIDGE_SHARE = 2.6;
/** Minimum usable width before an edge is closed to every wheeled vehicle. */
const MIN_USABLE = 0.8;

/** Loading zones take every family; the spur width decides which ones fit. */
export const ZONE_VEHICLES: VehicleType[] = [...VEHICLE_TYPES];
/** Lanes are too narrow for oxen, horses and caravans. */
export const ALLEY_VEHICLES: VehicleType[] = ["wheelbarrow", "hand_cart", "sedan_chair", "mule_cart"];

const KIND_SPEED: Record<TransportEdgeKind, number> = {
  street: 1.5,
  alley: 1.05,
  riverside: 1.15,
  bridge: 0.95,
  plaza: 1.0,
  "loading-zone": 0.7,
};

const KIND_COST: Record<TransportEdgeKind, number> = {
  street: 1,
  alley: 1.3,
  riverside: 1.15,
  bridge: 1.4,
  plaza: 1.2,
  "loading-zone": 1.5,
};

export interface EdgeRestrictionInput {
  width: number;
  kind: TransportEdgeKind;
  streetClass?: string;
}

export interface EdgeRestriction {
  allowedVehicleTypes: VehicleType[];
  maxVehicleWidth: number;
  maxVehicleLength: number;
  maxSpeed: number;
  isNarrow: boolean;
  costFactor: number;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Space actually left for wheels once the pedestrian margin is removed. */
export function usableWidth(width: number, kind: TransportEdgeKind): number {
  const share = kind === "bridge" ? BRIDGE_SHARE : PEDESTRIAN_SHARE;
  return round(Math.max(MIN_USABLE, width - share));
}

/** Candidate vehicle families before the width test is applied. */
export function candidateVehicles(kind: TransportEdgeKind, streetClass?: string): VehicleType[] {
  if (kind === "loading-zone") return [...ZONE_VEHICLES];
  if (kind === "alley") return [...ALLEY_VEHICLES];
  if (kind === "bridge") return [...VEHICLE_TYPES];
  if (streetClass === "alley") return [...ALLEY_VEHICLES];
  return [...VEHICLE_TYPES];
}

export function restrictionsFor(input: EdgeRestrictionInput): EdgeRestriction {
  const usable = usableWidth(input.width, input.kind);
  const maxVehicleLength =
    usable < 1.8 ? 2.4 : input.kind === "bridge" ? (usable < 3 ? 4.5 : 8) : 7.5;
  const allowedVehicleTypes = candidateVehicles(input.kind, input.streetClass).filter(
    (type) => VEHICLE_WIDTH[type] <= usable + 1e-6 && VEHICLE_LENGTH[type] <= maxVehicleLength + 1e-6,
  );
  const isNarrow = usable < 2.2;
  const maxSpeed = round(KIND_SPEED[input.kind] * (isNarrow ? 0.8 : 1));
  const costFactor = round(KIND_COST[input.kind] + (isNarrow ? 0.25 : 0) + (1 / Math.max(usable, 0.8)) * 0.1);
  return {
    allowedVehicleTypes,
    maxVehicleWidth: usable,
    maxVehicleLength,
    maxSpeed,
    isNarrow,
    costFactor,
  };
}

/** True when the vehicle body fits inside the edge restriction. */
export function vehicleFits(
  restriction: { allowedVehicleTypes: VehicleType[]; maxVehicleWidth: number; maxVehicleLength: number },
  type: VehicleType,
  width: number,
  length: number,
): boolean {
  if (!restriction.allowedVehicleTypes.includes(type)) return false;
  return width <= restriction.maxVehicleWidth + 1e-6 && length <= restriction.maxVehicleLength + 1e-6;
}
