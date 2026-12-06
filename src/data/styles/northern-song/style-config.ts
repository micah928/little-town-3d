import type { HistoricalArchetype, HistoricalRoofForm } from "./architecture-config";
import type { StreetClass } from "./street-config";
import type { MaterialPalette } from "./material-config";

export type TownStylePreset = "default-modern" | "northern-song-bianjing";

export interface HistoricalTownStyle {
  id: "northern-song-bianjing";
  period: "northern-song";

  visualStyle: {
    realism: number;
    detailLevel: number;
    colorSaturation: number;
  };

  urbanForm: {
    streetPattern: "organic";
    riverEnabled: boolean;
    marketEnabled: boolean;
    blockDensity: number;
  };

  architecture: {
    roofStyle: HistoricalRoofForm[];
    wallMaterials: ("plaster" | "brick")[];
    timberStyle: "dark" | "warm";
    eavesDepth: number;
  };
}

export const NORTHERN_SONG_STYLE: HistoricalTownStyle = {
  id: "northern-song-bianjing",
  period: "northern-song",
  visualStyle: { realism: 0.72, detailLevel: 0.8, colorSaturation: 0.55 },
  urbanForm: { streetPattern: "organic", riverEnabled: true, marketEnabled: true, blockDensity: 0.85 },
  architecture: {
    roofStyle: ["gable", "overhang", "hip", "lean-to"],
    wallMaterials: ["plaster", "brick"],
    timberStyle: "dark",
    eavesDepth: 1.2,
  },
};

export interface StylePresetEntry {
  id: TownStylePreset;
  label: string;
  description: string;
  /** Default town name shown in the control panel. */
  townName: string;
  /** Default seed offered when the preset is picked. */
  defaultSeed: string;
}

export const STYLE_PRESETS: StylePresetEntry[] = [
  { id: "default-modern", label: "现代小镇", description: "阶段 2 的现代程序化小镇", townName: "Little Town", defaultSeed: "little-town-001" },
  { id: "northern-song-bianjing", label: "北宋汴京", description: "汴河、虹桥与沿河商业街市", townName: "汴京", defaultSeed: "bianjing-001" },
];

export type { HistoricalArchetype, HistoricalRoofForm, MaterialPalette, StreetClass };
