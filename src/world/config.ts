import type { RoadType, ZoneType } from "./types";

export interface RoadWidths {
  arterial: number;
  collector: number;
  local: number;
}

export interface RoadLine {
  coordinate: number;
  type: RoadType;
}


/**
 * Stage 7 scale-up. Absent means the Stage 6 town: one household per dwelling
 * and a building budget of 76. Present means the city is expected to house
 * `targetPopulation` people, so every frontage parcel is built and dwellings
 * are allowed to hold several households.
 */
export interface HousingConfig {
  /** Residents the housing stock must be able to hold. */
  targetPopulation: number;
  /** Floor area allotted to one resident, in m². */
  areaPerResident: number;
  /** Most households a single dwelling may hold. */
  maxHouseholdsPerBuilding: number;
}

export interface TownConfig {
  seed: string;
  name: string;
  /** Generation profile. Absent means the original modern town. */
  stylePreset?: "northern-song-bianjing";
  width: number;
  depth: number;
  verticalRoads: RoadLine[];
  horizontalRoads: RoadLine[];
  roadWidths: RoadWidths;
  sidewalkWidth: number;
  minParcelArea: number;
  targetParcelArea: number;
  buildingDensity: number;
  greenDensity: number;
  parkChance: number;
  /** Stage 7 population target; absent keeps the Stage 6 town. */
  population?: HousingConfig;
  minBuildingHeight: number;
  maxBuildingHeight: number;
  floorHeight: number;
  generation: {
    roadGrid: boolean;
    parcels: boolean;
    zoning: boolean;
    buildings: boolean;
    landscape: boolean;
  };
}

export const DEFAULT_TOWN_CONFIG: TownConfig = {
  seed: "little-town-001",
  name: "Little Town",
  width: 240,
  depth: 200,

  verticalRoads: [
    { coordinate: -80, type: "local" },
    { coordinate: -25, type: "collector" },
    { coordinate: 30, type: "arterial" },
    { coordinate: 85, type: "collector" },
  ],
  horizontalRoads: [
    { coordinate: -65, type: "local" },
    { coordinate: -10, type: "arterial" },
    { coordinate: 45, type: "collector" },
  ],

  roadWidths: { arterial: 12, collector: 8, local: 6 },
  sidewalkWidth: 2.5,

  minParcelArea: 160,
  targetParcelArea: 520,

  buildingDensity: 0.75,
  greenDensity: 0.5,
  parkChance: 0.18,
  minBuildingHeight: 4,
  maxBuildingHeight: 32,
  floorHeight: 3.2,

  generation: {
    roadGrid: true,
    parcels: true,
    zoning: true,
    buildings: true,
    landscape: true,
  },
};

export const ZONE_LABELS: Record<ZoneType, string> = {
  residential: "住宅区",
  commercial: "商业区",
  office: "办公区",
  civic: "公共服务区",
  park: "公园绿地",
  mixed: "混合功能区",
};
