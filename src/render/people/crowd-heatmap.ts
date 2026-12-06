import type { PedestrianTransform } from "../../simulation/pedestrians/pedestrian-types";

/** One square metre cell of the crowd grid, in world metres. */
export interface HeatCell {
  x: number;
  z: number;
  count: number;
}

/**
 * Bin standing and walking residents onto a coarse grid.
 *
 * A heat map must show where people actually are, so this reads the walkers'
 * live positions and nothing else. Cells are returned in a stable order so the
 * same crowd always yields the same instance buffers.
 */
export function binCrowd(
  transforms: readonly PedestrianTransform[],
  cellSize = 10,
  minCount = 1,
): HeatCell[] {
  if (cellSize <= 0) return [];
  const buckets = new Map<string, HeatCell>();
  for (const transform of transforms) {
    const cx = Math.floor(transform.position.x / cellSize);
    const cz = Math.floor(transform.position.z / cellSize);
    const key = `${cx}:${cz}`;
    const cell = buckets.get(key);
    const x = (cx + 0.5) * cellSize;
    const z = (cz + 0.5) * cellSize;
    if (cell) cell.count += 1;
    else buckets.set(key, { x, z, count: 1 });
  }
  return [...buckets.values()]
    .filter((cell) => cell.count >= minCount)
    .sort((a, b) => b.count - a.count || a.x - b.x || a.z - b.z);
}

/** 0 for an empty cell, 1 for the busiest one; drives the overlay colour. */
export function heatIntensity(count: number, max: number): number {
  if (count <= 0) return 0;
  if (max <= 1) return 0.35;
  return Math.min(1, 0.25 + (count / max) * 0.75);
}
