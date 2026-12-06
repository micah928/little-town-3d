import type { HousingConfig, TownConfig } from "./config";
import { DEFAULT_TOWN_CONFIG } from "./config";

/**
 * The two cities this project ships. Stage 6 is 240 x 200 m with 63 buildings
 * and roughly a hundred residents; Stage 7 keeps the same generator but opens
 * the map to 360 x 300 m so every frontage lot can be built and a thousand
 * people have a roof. Nothing else about the generator changes, which is why
 * the Stage 6 acceptance runs stay reproducible.
 */
export type CityScaleId = "stage6" | "stage7";

export interface CityScale {
  id: CityScaleId;
  width: number;
  depth: number;
  /** Housing policy; absent means one household per dwelling. */
  population?: HousingConfig;
}

export const STAGE6_SCALE: CityScale = { id: "stage6", width: 240, depth: 200 };

/**
 * 8.5 m² of dwelling floor per resident is dense even for a Song capital, but
 * it is what a shop house actually held: a family behind the counter, another
 * above it, and lodgers in the back rooms. The stock then supports about 1,790
 * people, so 1,200 is the working city and 1,500 the stress case.
 */
export const STAGE7_SCALE: CityScale = {
  id: "stage7",
  width: 360,
  depth: 300,
  population: { targetPopulation: 1200, areaPerResident: 8.5, maxHouseholdsPerBuilding: 8 },
};

export const CITY_SCALES: Record<CityScaleId, CityScale> = { stage6: STAGE6_SCALE, stage7: STAGE7_SCALE };

/** A full TownConfig for one of the two cities. */
export function cityConfig(scale: CityScaleId = "stage7", partial: Partial<TownConfig> = {}): TownConfig {
  const chosen = CITY_SCALES[scale];
  return {
    ...DEFAULT_TOWN_CONFIG,
    seed: "little-town-001",
    stylePreset: "northern-song-bianjing",
    width: chosen.width,
    depth: chosen.depth,
    population: chosen.population ? { ...chosen.population } : undefined,
    ...partial,
  };
}
