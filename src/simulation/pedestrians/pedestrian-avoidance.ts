import type { WorldPoint3 } from "../../world/coordinates";
import type { GridEntry, PedestrianSpatialGrid } from "./pedestrian-spatial-grid";

export interface AvoidanceResult {
  position: WorldPoint3;
  /** 1 when the lane is free, lower when the walker has to give way. */
  speedFactor: number;
}

const MAX_LATERAL = 0.3;
const PERSONAL_SPACE = 1.1;
const SCAN_RADIUS = 2.2;
const HEAD_ON_COS = -0.3;
const FOLLOWING_COS = 0.5;
const FOLLOWING_GAP = 0.9;
const MIN_SPEED_FACTOR = 0.2;

/**
 * Deterministic sidestep: each resident keeps a stable lane offset derived from
 * its id, then yields slightly more when somebody is directly ahead. Neighbours
 * that report a heading are classified, so two walkers meeting head-on both keep
 * their lane and slow down, while somebody behind a slower walker queues instead
 * of walking through them. The offset never exceeds 0.3 m, which stays inside the
 * narrowest walk edge (2.4 m).
 */
export function resolveAvoidance(
  residentId: string,
  position: WorldPoint3,
  heading: number,
  grid: PedestrianSpatialGrid,
): AvoidanceResult {
  const laneSign = laneOf(residentId);
  let push = 0;
  let close = 0;
  let headOn = 0;
  let following = 0;
  let queue = 0;
  let giveWay = 0;
  const forwardX = Math.sin(heading);
  const forwardZ = Math.cos(heading);
  grid.forEachNeighbour(position, SCAN_RADIUS, (entry) => {
    if (entry.residentId === residentId) return;
    const dx = entry.position.x - position.x;
    const dz = entry.position.z - position.z;
    const distance = Math.hypot(dx, dz);
    if (distance > PERSONAL_SPACE) return;
    close += 1;
    push += laneSign * (PERSONAL_SPACE - distance) * 0.25;
    // Two walkers on the same route can otherwise stay exactly on top of each
    // other; the larger id always yields, so the pair separates instead of
    // travelling glued together.
    if (distance < 0.35 && entry.residentId < residentId) giveWay += 1;
    if (entry.heading === undefined) return;
    if (forwardX * dx + forwardZ * dz <= 0) return;
    const alignment = Math.cos(heading - entry.heading);
    if (alignment < HEAD_ON_COS) headOn += 1;
    else if (alignment > FOLLOWING_COS) {
      following += 1;
      if (distance < FOLLOWING_GAP) queue += 1;
    }
  });
  // Head-on pairs both keep their own lane, so they pass instead of swapping sides.
  const laneBias = laneSign * (0.16 + Math.min(0.08, headOn * 0.04));
  const lateral = Math.max(-MAX_LATERAL, Math.min(MAX_LATERAL, laneBias + push));
  let speedFactor = close >= 3 ? 0.72 : close >= 1 ? 0.9 : 1;
  if (headOn > 0) speedFactor *= 0.9;
  if (following > 0 && queue > 0) speedFactor *= 0.7;
  if (queue >= 2) speedFactor *= 0.6;
  if (giveWay > 0) speedFactor *= 0.5;
  return {
    position: {
      x: position.x + Math.cos(heading) * lateral,
      y: position.y,
      z: position.z - Math.sin(heading) * lateral,
    },
    speedFactor: Math.max(MIN_SPEED_FACTOR, speedFactor),
  };
}

export function laneOf(residentId: string): number {
  let hash = 0;
  for (let i = 0; i < residentId.length; i++) hash = (hash * 31 + residentId.charCodeAt(i)) | 0;
  return (hash & 1) === 0 ? 1 : -1;
}

export function nearbyCount(grid: PedestrianSpatialGrid, position: WorldPoint3, radius = 1.6): number {
  return grid.countNeighbours(position, radius);
}

export type { GridEntry };
