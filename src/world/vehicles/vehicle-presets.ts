import type { VehicleType } from "../transport/transport-types";
import { VEHICLE_LENGTH, VEHICLE_WIDTH } from "../transport/transport-types";

/**
 * Which crew and draught animals accompany a vehicle. These numbers are a
 * gameplay-scale reconstruction, not an archaeological measurement.
 */
export type VehicleTraction = "pushed" | "pulled" | "carried" | "animal";

export interface VehiclePreset {
  type: VehicleType;
  label: string;
  traction: VehicleTraction;
  /** Human crew beside the vehicle (driver, porters). */
  crew: number;
  /** Draught animals in front of the vehicle. */
  animals: number;
  animalKind?: "mule" | "horse" | "ox" | "camel";
  width: number;
  length: number;
  height: number;
  wheelRadius: number;
  wheels: 1 | 2 | 4;
  /** Metres per simulated second on an open street. */
  speed: number;
  /** Cargo units. */
  capacity: number;
  colour: string;
  accent: string;
  /** Narrow streets force this vehicle to wait for oncoming traffic. */
  needsPassingSpace: boolean;
}

const PRESETS: VehiclePreset[] = [
  {
    type: "wheelbarrow",
    label: "独轮车",
    traction: "pushed",
    crew: 1,
    animals: 0,
    width: VEHICLE_WIDTH.wheelbarrow,
    length: VEHICLE_LENGTH.wheelbarrow,
    height: 0.85,
    wheelRadius: 0.34,
    wheels: 1,
    speed: 1.1,
    capacity: 2,
    colour: "#8c6a45",
    accent: "#d9cbb2",
    needsPassingSpace: false,
  },
  {
    type: "hand_cart",
    label: "人力车",
    traction: "pulled",
    crew: 2,
    animals: 0,
    width: VEHICLE_WIDTH.hand_cart,
    length: VEHICLE_LENGTH.hand_cart,
    height: 1.0,
    wheelRadius: 0.4,
    wheels: 2,
    speed: 1.0,
    capacity: 4,
    colour: "#7d5a3c",
    accent: "#c8b79a",
    needsPassingSpace: false,
  },
  {
    type: "sedan_chair",
    label: "轿子",
    traction: "carried",
    crew: 2,
    animals: 0,
    width: VEHICLE_WIDTH.sedan_chair,
    length: VEHICLE_LENGTH.sedan_chair,
    height: 2.0,
    wheelRadius: 0,
    wheels: 2,
    speed: 1.15,
    capacity: 0,
    colour: "#7a4a3a",
    accent: "#b98a5a",
    needsPassingSpace: false,
  },
  {
    type: "mule_cart",
    label: "驴车",
    traction: "animal",
    crew: 1,
    animals: 1,
    animalKind: "mule",
    width: VEHICLE_WIDTH.mule_cart,
    length: VEHICLE_LENGTH.mule_cart,
    height: 1.55,
    wheelRadius: 0.42,
    wheels: 2,
    speed: 1.25,
    capacity: 8,
    colour: "#8a6642",
    accent: "#b9a888",
    needsPassingSpace: true,
  },
  {
    type: "horse_cart",
    label: "马车",
    traction: "animal",
    crew: 1,
    animals: 1,
    animalKind: "horse",
    width: VEHICLE_WIDTH.horse_cart,
    length: VEHICLE_LENGTH.horse_cart,
    height: 1.7,
    wheelRadius: 0.46,
    wheels: 2,
    speed: 1.45,
    capacity: 10,
    colour: "#6f4a34",
    accent: "#a88a63",
    needsPassingSpace: true,
  },
  {
    type: "ox_cart",
    label: "牛车",
    traction: "animal",
    crew: 1,
    animals: 1,
    animalKind: "ox",
    width: VEHICLE_WIDTH.ox_cart,
    length: VEHICLE_LENGTH.ox_cart,
    height: 1.6,
    wheelRadius: 0.5,
    wheels: 2,
    speed: 0.8,
    capacity: 14,
    colour: "#7c5636",
    accent: "#9d8464",
    needsPassingSpace: true,
  },
  {
    type: "camel_caravan",
    label: "驼队",
    traction: "animal",
    crew: 2,
    animals: 2,
    animalKind: "camel",
    width: VEHICLE_WIDTH.camel_caravan,
    length: VEHICLE_LENGTH.camel_caravan,
    height: 2.3,
    wheelRadius: 0,
    wheels: 2,
    speed: 0.95,
    capacity: 18,
    colour: "#8d6f4d",
    accent: "#c4a878",
    needsPassingSpace: true,
  },
];

export const VEHICLE_PRESETS: VehiclePreset[] = PRESETS;

export function vehiclePreset(type: VehicleType): VehiclePreset {
  const preset = PRESETS.find((candidate) => candidate.type === type);
  if (!preset) throw new Error("unknown vehicle preset: " + type);
  return preset;
}
