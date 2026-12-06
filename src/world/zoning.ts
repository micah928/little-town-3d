import type { TownBlock, ZoneType, RoadType } from "./types";
import type { TownConfig } from "./config";

/** Distance (in metres) within which a block counts as "arterial adjacent". */
const ARTERIAL_ADJACENT_DISTANCE = 30;

function rectilinearDistance(
  a: { x: number; z: number },
  b: { x: number; z: number }
): number {
  return Math.abs(a.x - b.x) + Math.abs(a.z - b.z);
}

function hasNearbyArterial(
  block: TownBlock,
  lines: Array<{ coordinate: number; type: RoadType }>,
  axis: "x" | "z"
): boolean {
  return lines.some((l) => {
    if (l.type !== "arterial") return false;
    const centre = block.center;
    return Math.abs(centre[axis] - l.coordinate) <= ARTERIAL_ADJACENT_DISTANCE;
  });
}

/**
 * Assign zones to blocks following the planning rules:
 *  - centre → commercial
 *  - arterial-adjacent → office or commercial
 *  - periphery → residential (dominant)
 *  - some large periphery blocks → civic
 *  - parkChance chance of a suitable block becoming park
 */
export function assignZones(
  config: TownConfig,
  blocks: TownBlock[],
  verticals: Array<{ coordinate: number; type: RoadType }>,
  horizontals: Array<{ coordinate: number; type: RoadType }>,
  rng: () => number
): void {
  if (blocks.length === 0) return;

  const xs = blocks.map((b) => b.center.x);
  const zs = blocks.map((b) => b.center.z);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cz = (Math.min(...zs) + Math.max(...zs)) / 2;

  const maxDx = Math.max(...blocks.map((b) => Math.abs(b.center.x - cx)));
  const maxDz = Math.max(...blocks.map((b) => Math.abs(b.center.z - cz)));
  const maxDiag = maxDx + maxDz || 1;

  const scored = blocks.map((b) => ({
    block: b,
    centrality: 1 - rectilinearDistance(b.center, { x: cx, z: cz }) / maxDiag,
  }));
  scored.sort((a, b) => b.centrality - a.centrality);

  const total = scored.length;
  const commercialQuota = Math.max(2, Math.round(total * 0.15));
  const officeQuota = Math.max(1, Math.round(total * 0.15));
  const civicQuota = Math.max(1, Math.round(total * 0.07));
  const parkQuota = Math.round(total * config.parkChance);

  let commercialAssigned = 0;
  let officeAssigned = 0;
  let civicAssigned = 0;
  let parkAssigned = 0;

  for (const { block, centrality } of scored) {
    let zone: ZoneType;

    if (centrality > 0.82 && commercialAssigned < commercialQuota) {
      zone = "commercial";
      commercialAssigned++;
    } else if (
      centrality > 0.55 &&
      (hasNearbyArterial(block, verticals, "x") || hasNearbyArterial(block, horizontals, "z")) &&
      officeAssigned < officeQuota
    ) {
      zone = rng() < 0.6 ? "office" : "commercial";
      if (zone === "office") officeAssigned++; else commercialAssigned++;
    } else if (civicAssigned < civicQuota && block.area > config.targetParcelArea * 3 && rng() < 0.5) {
      zone = "civic";
      civicAssigned++;
    } else if (parkAssigned < parkQuota && block.area > config.targetParcelArea * 2 && rng() < 0.7) {
      zone = "park";
      parkAssigned++;
    } else {
      zone = "residential";
    }

    block.zone = zone;
  }

  // Guarantee at least one park if quota > 0 but none assigned.
  if (parkQuota > 0 && parkAssigned === 0) {
    const candidate = scored.find((s) => s.block.area > config.targetParcelArea * 2);
    if (candidate) candidate.block.zone = "park";
  }
}
