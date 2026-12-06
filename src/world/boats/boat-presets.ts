export type BoatType = "caochuan" | "freighter" | "passenger" | "combo" | "pleasure" | "fishing";

export interface BoatPreset {
  type: BoatType;
  label: string;
  length: number;
  width: number;
  draft: number;
  /** Mast height above the waterline when raised. */
  mastHeight: number;
  /** Simulated seconds the crew needs to lower the mast. */
  loweringSeconds: number;
  raisingSeconds: number;
  capacity: number;
  crew: number;
  /** Metres per simulated second on open water. */
  speed: number;
  hullColour: string;
  cabinColour: string;
  mastColour: string;
  oars: number;
}

export const BOAT_PRESETS: BoatPreset[] = [
  {
    type: "caochuan",
    label: "漕船",
    length: 18,
    width: 4.6,
    draft: 1.1,
    mastHeight: 13.5,
    loweringSeconds: 40,
    raisingSeconds: 46,
    capacity: 60,
    crew: 6,
    speed: 1.6,
    hullColour: "#6b4a32",
    cabinColour: "#8c6a45",
    mastColour: "#4b3a2a",
    oars: 4,
  },
  {
    type: "freighter",
    label: "货船",
    length: 14,
    width: 4.0,
    draft: 0.95,
    mastHeight: 11,
    loweringSeconds: 34,
    raisingSeconds: 40,
    capacity: 45,
    crew: 4,
    speed: 1.5,
    hullColour: "#75513a",
    cabinColour: "#8a6b4b",
    mastColour: "#4a3a2b",
    oars: 2,
  },
  {
    type: "passenger",
    label: "客船",
    length: 12,
    width: 3.6,
    draft: 0.8,
    mastHeight: 9,
    loweringSeconds: 30,
    raisingSeconds: 34,
    capacity: 16,
    crew: 4,
    speed: 1.9,
    hullColour: "#7d5a3e",
    cabinColour: "#a68663",
    mastColour: "#52402e",
    oars: 2,
  },
  {
    type: "combo",
    label: "客货两用船",
    length: 15,
    width: 3.8,
    draft: 0.9,
    mastHeight: 10,
    loweringSeconds: 32,
    raisingSeconds: 36,
    capacity: 26,
    crew: 5,
    speed: 1.7,
    hullColour: "#6f4e36",
    cabinColour: "#93744f",
    mastColour: "#4d3c2c",
    oars: 2,
  },
  {
    type: "pleasure",
    label: "游船",
    length: 9,
    width: 2.8,
    draft: 0.6,
    mastHeight: 5,
    loweringSeconds: 20,
    raisingSeconds: 24,
    capacity: 6,
    crew: 2,
    speed: 2.1,
    hullColour: "#8a5a3c",
    cabinColour: "#b98a5a",
    mastColour: "#5a4630",
    oars: 2,
  },
  {
    type: "fishing",
    label: "小船",
    length: 6,
    width: 1.9,
    draft: 0.45,
    mastHeight: 3.2,
    loweringSeconds: 14,
    raisingSeconds: 16,
    capacity: 6,
    crew: 1,
    speed: 1.3,
    hullColour: "#6d5236",
    cabinColour: "#8f6f4a",
    mastColour: "#4a3a28",
    oars: 2,
  },
];

export function boatPreset(type: BoatType): BoatPreset {
  const preset = BOAT_PRESETS.find((candidate) => candidate.type === type);
  if (!preset) throw new Error("unknown boat preset: " + type);
  return preset;
}

export const BOAT_LABELS: Record<BoatType, string> = {
  caochuan: "漕船",
  freighter: "货船",
  passenger: "客船",
  combo: "客货两用船",
  pleasure: "游船",
  fishing: "小船",
};
