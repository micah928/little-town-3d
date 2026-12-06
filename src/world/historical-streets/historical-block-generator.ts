import type { TownBlock, RoadNetwork, ZoneType, RiverSystem, Bridge } from "../types";
import type { TownConfig } from "../config";
import type { StreetLine, StreetLayout } from "./road-layout";
import type { HistoricalLayout } from "../../data/styles/northern-song/street-config";
import { riverDistance, riverHalfCorridor } from "../river/river-geometry";
import { ensureCCW, polygonAbsArea, polygonCentroid } from "../coordinates";
import { seededRandom } from "../../core/random";

const MIN_BLOCK_SIDE = 8;
const BOUNDARY_INSET = 2;
/** How many large quiet blocks stay open as green space. */
const PARK_BLOCKS = 3;
/** Open ground kept around each bridge foot for the market and the view. */
const BRIDGEHEAD_CLEARANCE = 13;

export interface FrontageInfo {
  side: 0 | 1 | 2 | 3;
  streetClass: StreetLine["streetClass"];
  coordinate: number;
}

export interface PlannedBlock {
  block: TownBlock;
  frontages: FrontageInfo[];
  /** Block-local rectangle before inset, used by the parcel splitter. */
  rect: { minX: number; maxX: number; minZ: number; maxZ: number };
}

export function generateHistoricalBlocks(
  config: TownConfig,
  river: RiverSystem,
  streetLayout: StreetLayout,
  network: RoadNetwork,
  bridges: Bridge[],
  layout: HistoricalLayout
): PlannedBlock[] {
  const rng = seededRandom(`${config.seed}:northern-song:blocks`);
  const xs = [-config.width / 2, ...streetLayout.verticals.map((v) => v.coordinate), config.width / 2];
  const zs = [-config.depth / 2, ...streetLayout.horizontals.map((h) => h.coordinate), config.depth / 2];
  const clearance = riverHalfCorridor(river) + 4;
  const planned: PlannedBlock[] = [];
  let seq = 0;

  for (let i = 0; i < xs.length - 1; i++) {
    for (let j = 0; j < zs.length - 1; j++) {
      const west = streetLayout.verticals.find((v) => Math.abs(v.coordinate - xs[i]) < 0.01);
      const east = streetLayout.verticals.find((v) => Math.abs(v.coordinate - xs[j + 1]) < 0.01);
      const north = streetLayout.horizontals.find((h) => Math.abs(h.coordinate - zs[j]) < 0.01);
      const south = streetLayout.horizontals.find((h) => Math.abs(h.coordinate - zs[j + 1]) < 0.01);

      const rect = {
        minX: xs[i] + (west ? west.halfInset : BOUNDARY_INSET),
        maxX: xs[i + 1] - (east ? east.halfInset : BOUNDARY_INSET),
        minZ: zs[j] + (north ? north.halfInset : BOUNDARY_INSET),
        maxZ: zs[j + 1] - (south ? south.halfInset : BOUNDARY_INSET),
      };

      const w = rect.maxX - rect.minX;
      const d = rect.maxZ - rect.minZ;
      if (w < MIN_BLOCK_SIDE || d < MIN_BLOCK_SIDE) continue;

      const polygon = ensureCCW([
        { x: rect.minX, z: rect.minZ },
        { x: rect.maxX, z: rect.minZ },
        { x: rect.maxX, z: rect.maxZ },
        { x: rect.minX, z: rect.maxZ },
      ]);

      if (blockTouchesRiver(polygon, river, clearance)) continue;

      const center = polygonCentroid(polygon);
      if (touchesBridgehead(center, bridges, BRIDGEHEAD_CLEARANCE)) continue;
      const frontages: FrontageInfo[] = [];
      if (south) frontages.push({ side: 0, streetClass: south.streetClass, coordinate: south.coordinate });
      if (east) frontages.push({ side: 1, streetClass: east.streetClass, coordinate: east.coordinate });
      if (north) frontages.push({ side: 2, streetClass: north.streetClass, coordinate: north.coordinate });
      if (west) frontages.push({ side: 3, streetClass: west.streetClass, coordinate: west.coordinate });

      if (frontages.length === 0) continue;

      const block: TownBlock = {
        id: `block-${(seq++).toString().padStart(3, "0")}`,
        polygon,
        center,
        area: polygonAbsArea(polygon),
        zone: classifyZone(center, w, d, frontages, layout, bridges, rng),
        parcelIds: [],
        frontageRoadIds: frontages
          .map((f) => findRoadAlong(network, f))
          .filter((id): id is string => !!id),
      };

      planned.push({ block, frontages, rect });
    }
  }

  // A town of nothing but shops is not 汴京: a few large non-trading blocks are
  // kept open for willows, vegetable plots and threshing floors.
  planned
    .filter((entry) => entry.block.zone !== "commercial" && entry.block.area >= 400)
    .sort((a, b) => b.block.area - a.block.area)
    .slice(0, PARK_BLOCKS)
    .forEach((entry) => {
      entry.block.zone = "park";
    });

  return planned;
}

/**
 * Bridges and riverbank land are not city blocks: anything within the corridor
 * plus a working margin is left open.
 */
export function blockTouchesRiver(
  polygon: Array<{ x: number; z: number }>,
  river: RiverSystem,
  clearance: number
): boolean {
  const samples: Array<{ x: number; z: number }> = [...polygon];
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    samples.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
  }
  const c = polygonCentroid(polygon);
  samples.push(c);
  return samples.some((p) => riverDistance(river, p) < clearance);
}

const STREET_PRIORITY: Record<FrontageInfo["streetClass"], number> = {
  "bridge-approach": 5,
  "market-main": 4,
  riverside: 3,
  connector: 2,
  alley: 1,
};

export function primaryFrontage(frontages: FrontageInfo[]): FrontageInfo | null {
  let best: FrontageInfo | null = null;
  for (const f of frontages) {
    if (!best || STREET_PRIORITY[f.streetClass] > STREET_PRIORITY[best.streetClass]) best = f;
  }
  return best;
}

function classifyZone(
  center: { x: number; z: number },
  w: number,
  d: number,
  frontages: FrontageInfo[],
  layout: HistoricalLayout,
  bridges: Bridge[],
  rng: () => number
): ZoneType {
  const nearBridge = bridges.some(
    (b) => Math.hypot(center.x - b.center.x, center.z - b.center.z) < layout.bridgeheadRadius
  );
  if (nearBridge) return "commercial";

  const inCore = Math.hypot(center.x, center.z) < layout.coreRadius;
  const hasMarket = frontages.some((f) => f.streetClass === "market-main" || f.streetClass === "bridge-approach");
  const hasRiverside = frontages.some((f) => f.streetClass === "riverside");

  if (hasMarket) return "commercial";
  if (hasRiverside && rng() < 0.7) return "commercial";
  if (inCore && rng() < 0.45) return "mixed";
  if (w * d > 900 && rng() < 0.12) return "park";
  if (frontages.some((f) => f.streetClass === "connector") && rng() < 0.3) return "civic";
  return "residential";
}

function touchesBridgehead(
  center: { x: number; z: number },
  bridges: Bridge[],
  radius: number
): boolean {
  return bridges.some(
    (b) =>
      Math.hypot(center.x - b.start.x, center.z - b.start.z) < radius ||
      Math.hypot(center.x - b.end.x, center.z - b.end.z) < radius
  );
}

export function findRoadAlong(network: RoadNetwork, frontage: FrontageInfo): string | null {
  for (const edge of network.edges) {
    const first = edge.points[0];
    const last = edge.points[edge.points.length - 1];
    const horizontal = Math.abs(first.z - last.z) < 0.01;
    const vertical = Math.abs(first.x - last.x) < 0.01;
    if (frontage.side === 0 || frontage.side === 2) {
      if (horizontal && Math.abs(first.z - frontage.coordinate) < 0.9) return edge.id;
    } else if (vertical && Math.abs(first.x - frontage.coordinate) < 0.9) {
      return edge.id;
    }
  }
  return null;
}
