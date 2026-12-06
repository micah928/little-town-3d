import type { TownWorld } from "./types";
import type { TownConfig } from "./config";
import { DEFAULT_TOWN_CONFIG } from "./config";
import { seededRandom } from "../core/random";
import { generateRoadNetwork } from "./roads";
import { generateBlocks } from "./blocks";
import { generateParcels } from "./parcels";
import { assignZones } from "./zoning";
import { generateBuildings } from "./buildings";
import { generateLandscape } from "./landscape";
import { validateWorld, type ValidationResult } from "./validation";
import type { GreenSpace } from "./types";
import { polygonAbsArea, polygonCentroid } from "./coordinates/coordinate-utils";
import { generateBianjingTown } from "./historical-generation/bianjing-generator";

export interface GenerationOptions {
  config?: Partial<TownConfig>;
}

let generationCounter = 0;

/** Merge a partial config over the defaults. */
export function resolveConfig(partial?: Partial<TownConfig>): TownConfig {
  return { ...DEFAULT_TOWN_CONFIG, ...partial };
}

/**
 * Main deterministic town generation pipeline.
 * Same seed + same config → byte-identical TownWorld.
 */
export function generateTown(options: GenerationOptions = {}): TownWorld {
  const config = resolveConfig(options.config);
  if (config.stylePreset === "northern-song-bianjing") return generateBianjingTown(config);
  const rng = seededRandom(config.seed);

  const minX = -config.width / 2;
  const maxX = config.width / 2;
  const minZ = -config.depth / 2;
  const maxZ = config.depth / 2;

  const roads = generateRoadNetwork(config);
  const blocks = generateBlocks(config, config.verticalRoads, config.horizontalRoads);
  assignZones(config, blocks, config.verticalRoads, config.horizontalRoads, rng);
  const parcels = generateParcels(config, blocks, rng);
  const buildings = generateBuildings(config, parcels, blocks, rng);

  // Sync block.parcelIds.
  for (const block of blocks) {
    block.parcelIds = parcels.filter((p) => p.blockId === block.id).map((p) => p.id);
  }

  // Green spaces: every park block becomes one, plus block lawns for empty gaps.
  const greenSpaces: GreenSpace[] = [];
  for (const block of blocks) {
    if (block.zone === "park") {
      greenSpaces.push({
        id: `green-${block.id}`,
        kind: "park",
        polygon: block.polygon,
        center: block.center,
        area: block.area,
      });
    }
  }

  const partial = {
    id: config.seed,
    seed: config.seed,
    config,
    bounds: { minX, maxX, minZ, maxZ },
    roads,
    blocks,
    parcels,
    buildings,
    greenSpaces,
  };

  const props = generateLandscape(config, partial);
  const world: TownWorld = { ...partial, props };
  void generationCounter;
  return world;
}

export { validateWorld };
export type { ValidationResult };
export { polygonAbsArea, polygonCentroid };
