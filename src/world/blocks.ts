import type { TownBlock, RoadType } from "./types";
import type { TownConfig } from "./config";
import { polygonAbsArea, polygonCentroid, ensureCCW } from "./coordinates/coordinate-utils";
import type { WorldPoint2 } from "./coordinates";

/**
 * Build town blocks from the rectilinear grid defined by road centre-lines.
 * Each block is the rectangle between two adjacent vertical roads and two
 * adjacent horizontal roads, inset by half road-width + sidewalk on each side.
 */
export function generateBlocks(
  config: TownConfig,
  verticals: Array<{ coordinate: number; type: RoadType }>,
  horizontals: Array<{ coordinate: number; type: RoadType }>
): TownBlock[] {
  const blocks: TownBlock[] = [];
  let seq = 0;

  const vs = [...verticals].sort((a, b) => a.coordinate - b.coordinate);
  const hs = [...horizontals].sort((a, b) => a.coordinate - b.coordinate);

  // Boundary lines: town edges act as outer roads.
  const allX = [-config.width / 2, ...vs.map((v) => v.coordinate), config.width / 2];
  const allZ = [-config.depth / 2, ...hs.map((h) => h.coordinate), config.depth / 2];

  for (let i = 0; i < allX.length - 1; i++) {
    for (let j = 0; j < allZ.length - 1; j++) {
      const x0 = allX[i];
      const x1 = allX[i + 1];
      const z0 = allZ[j];
      const z1 = allZ[j + 1];

      const x0Type: RoadType = i === 0 ? "arterial" : vs[i - 1].type;
      const x1Type: RoadType = i === vs.length ? "arterial" : vs[i].type;
      const z0Type: RoadType = j === 0 ? "arterial" : hs[j - 1].type;
      const z1Type: RoadType = j === hs.length ? "arterial" : hs[j].type;

      const insetL = config.roadWidths[x0Type] / 2 + config.sidewalkWidth;
      const insetR = config.roadWidths[x1Type] / 2 + config.sidewalkWidth;
      const insetT = config.roadWidths[z0Type] / 2 + config.sidewalkWidth;
      const insetB = config.roadWidths[z1Type] / 2 + config.sidewalkWidth;

      const minX = x0 + insetL;
      const maxX = x1 - insetR;
      const minZ = z0 + insetT;
      const maxZ = z1 - insetB;

      if (maxX - minX < 8 || maxZ - minZ < 8) continue;

      const polygon: WorldPoint2[] = ensureCCW([
        { x: minX, z: minZ },
        { x: maxX, z: minZ },
        { x: maxX, z: maxZ },
        { x: minX, z: maxZ },
      ]);

      blocks.push({
        id: `block-${(seq++).toString().padStart(3, "0")}`,
        polygon,
        center: polygonCentroid(polygon),
        area: polygonAbsArea(polygon),
        zone: "residential", // placeholder, assigned by zoning
        parcelIds: [],
      });
    }
  }

  return blocks;
}
