import type { Parcel, TownBlock } from "./types";
import type { TownConfig } from "./config";
import {
  polygonAbsArea,
  polygonCentroid,
  ensureCCW,
} from "./coordinates/coordinate-utils";
import type { WorldPoint2 } from "./coordinates";

interface Rect {
  x: number;
  z: number;
  w: number;
  d: number;
}

function toPolygon(r: Rect): WorldPoint2[] {
  return ensureCCW([
    { x: r.x, z: r.z },
    { x: r.x + r.w, z: r.z },
    { x: r.x + r.w, z: r.z + r.d },
    { x: r.x, z: r.z + r.d },
  ]);
}

/** Split a rect along its longer axis into two children. */
function splitRect(r: Rect, targetArea: number, minArea: number, rng: () => number): Rect[] {
  if (r.w * r.d <= targetArea * 1.4) return [r];
  if (r.w * r.d < minArea * 2) return [r];

  const splitAlongWidth = r.w >= r.d;
  const ratio = 0.35 + rng() * 0.3; // 0.35..0.65
  const minSide = Math.sqrt(minArea);

  if (splitAlongWidth) {
    const cut = Math.round(r.w * ratio);
    if (cut < minSide || r.w - cut < minSide) return [r];
    return [
      ...splitRect({ ...r, w: cut }, targetArea, minArea, rng),
      ...splitRect({ ...r, x: r.x + cut, w: r.w - cut }, targetArea, minArea, rng),
    ];
  }
  const cut = Math.round(r.d * ratio);
  if (cut < minSide || r.d - cut < minSide) return [r];
  return [
    ...splitRect({ ...r, d: cut }, targetArea, minArea, rng),
    ...splitRect({ ...r, z: r.z + cut, d: r.d - cut }, targetArea, minArea, rng),
  ];
}

/**
 * Subdivide each block into parcels using recursive binary splitting along
 * the longer axis until parcels approach targetParcelArea.
 */
export function generateParcels(
  config: TownConfig,
  blocks: TownBlock[],
  rng: () => number
): Parcel[] {
  const parcels: Parcel[] = [];
  let seq = 0;

  for (const block of blocks) {
    if (block.zone === "park") {
      // Park blocks stay as one large parcel.
      continue;
    }
    const xs = block.polygon.map((p) => p.x);
    const zs = block.polygon.map((p) => p.z);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minZ = Math.min(...zs);
    const maxZ = Math.max(...zs);
    const rect: Rect = { x: minX, z: minZ, w: maxX - minX, d: maxZ - minZ };

    const rects = splitRect(rect, config.targetParcelArea, config.minParcelArea, rng);

    for (const r of rects) {
      const poly = toPolygon(r);
      parcels.push({
        id: `parcel-${(seq++).toString().padStart(3, "0")}`,
        blockId: block.id,
        polygon: poly,
        center: polygonCentroid(poly),
        area: polygonAbsArea(poly),
        zone: block.zone,
        setback: 2,
      });
    }
  }

  return parcels;
}
