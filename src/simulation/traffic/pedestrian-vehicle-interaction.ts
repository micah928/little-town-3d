import type { PedestrianSource } from "../pedestrians/pedestrian-types";

/** Counts pedestrians inside a circle; vehicles crawl through crowds. */
export function countPedestrians(source: PedestrianSource | null, x: number, z: number, radius: number): number {
  if (!source) return 0;
  let count = 0;
  for (const transform of source.transforms()) {
    const dx = transform.position.x - x;
    const dz = transform.position.z - z;
    if (dx * dx + dz * dz <= radius * radius) count += 1;
  }
  return count;
}

/** One or two people are walked around; a wall of people stops the cart. */
export function vehicleYieldFactor(pedestrians: number): number {
  if (pedestrians <= 0) return 1;
  if (pedestrians === 1) return 0.45;
  if (pedestrians === 2) return 0.25;
  return 0.12;
}
