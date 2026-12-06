import type { WorldBounds } from "../coordinates";
import type { TownConfig } from "../config";
import type {
  RiverSystem,
  RiverDock,
  Bridge,
  Storefront,
  HistoricalBuildingData,
} from "./historical";
import type { FrontagePlan } from "../riverfront/frontage-types";

export type { FrontagePlan, FrontageSegment, FrontageMetrics, FloorUse } from "../riverfront/frontage-types";

export type {
  RiverSystem,
  RiverDock,
  Bridge,
  BridgeType,
  Storefront,
  HistoricalBuildingData,
} from "./historical";

export type ZoneType =
  | "residential"
  | "commercial"
  | "office"
  | "civic"
  | "park"
  | "mixed";

export type RoadType = "arterial" | "collector" | "local";

export type BuildingType =
  | "house"
  | "townhouse"
  | "apartment"
  | "shop"
  | "office"
  | "school"
  | "civic_center"
  | "clinic";

export type RoofType = "flat" | "gabled";

export interface RoadNode {
  id: string;
  position: { x: number; z: number };
  type: "intersection" | "endpoint";
}

export interface RoadEdge {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  type: RoadType;
  width: number;
  points: { x: number; z: number }[];
  /** Historical street classification, present only for the Bianjing preset. */
  streetClass?: import("../../data/styles/northern-song/street-config").StreetClass;
  label?: string;
}

export interface RoadNetwork {
  nodes: RoadNode[];
  edges: RoadEdge[];
}

export interface TownBlock {
  id: string;
  polygon: { x: number; z: number }[];
  center: { x: number; z: number };
  area: number;
  zone: ZoneType;
  parcelIds: string[];
  /** Set by the historical planner so builders know which sides are street-facing. */
  frontageRoadIds?: string[];
}

export interface Parcel {
  id: string;
  blockId: string;
  polygon: { x: number; z: number }[];
  center: { x: number; z: number };
  area: number;
  zone: ZoneType;
  setback: number;
  buildingId?: string;
  /** Road this parcel's frontage opens onto, if any. */
  frontageRoadId?: string;
}

export interface Building {
  id: string;
  parcelId: string;
  blockId: string;
  zone: ZoneType;
  type: BuildingType;
  position: { x: number; y: number; z: number };
  width: number;
  depth: number;
  height: number;
  floors: number;
  rotation: number;
  roofType: RoofType;
  colorVariant: number;
  entrance: { x: number; y: number; z: number };
  footprintArea: number;
  historical?: HistoricalBuildingData;
}

export interface GreenSpace {
  id: string;
  kind: "park" | "lawn" | "median";
  polygon: { x: number; z: number }[];
  center: { x: number; z: number };
  area: number;
}

export const PLANT_SPECIES = ["locust", "maple", "ginkgo", "peach", "cypress"] as const;
export type PlantSpecies = (typeof PLANT_SPECIES)[number];

export type PropKind =
  | "tree"
  | "grass-tuft"
  | "bush"
  | "lamp"
  | "bench"
  | "bin"
  | "sign"
  | "reed"
  | "crate"
  | "basket"
  | "barrel"
  | "jar"
  | "table"
  | "counter"
  | "shelf"
  | "awning"
  | "signpost"
  | "wheelbarrow"
  | "cart"
  | "boat"
  | "mooring-post"
  | "awning-stall"
  | "plank"
  | "willow"
  | "pine"
  | "bamboo"
  | "flower-bed"
  | "stone-lantern"
  | "planter"
  | "stone-stele"
  | "incense-burner"
  | "rockery"
  | "river-rock"
  | "water-stairs";

export interface TownProp {
  id: string;
  kind: PropKind;
  position: { x: number; y: number; z: number };
  rotation: number;
  scale: number;
  /** Historical props carry their own tint so one geometry batch can vary colour. */
  variant?: number;
  /** Stable species id for canopy trees; never derived from an array index. */
  species?: PlantSpecies;
}

export interface TownWorld {
  id: string;
  seed: string;
  config: TownConfig;
  bounds: WorldBounds;
  roads: RoadNetwork;
  blocks: TownBlock[];
  parcels: Parcel[];
  buildings: Building[];
  greenSpaces: GreenSpace[];
  props: TownProp[];
  /** Which preset produced this world. Absent means the modern default. */
  stylePreset?: string;
  river?: RiverSystem;
  bridges?: Bridge[];
  docks?: RiverDock[];
  shops?: Storefront[];
  /** Measured river frontage: segments, per-bank continuity and gaps. */
  frontage?: FrontagePlan;
}
