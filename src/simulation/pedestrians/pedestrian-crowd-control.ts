import type { WorldPoint3 } from "../../world/coordinates";
import type { PedestrianSpatialGrid } from "./pedestrian-spatial-grid";

/**
 * Slow walkers down when a lane gets busy. Purely local: no global pass, so the
 * cost stays linear in pedestrians.
 */
export function crowdSpeedFactor(grid: PedestrianSpatialGrid, position: WorldPoint3, residentId: string): number {
  const neighbours = grid.countNeighbours(position, 1.6, residentId);
  if (neighbours >= 5) return 0.55;
  if (neighbours >= 3) return 0.75;
  if (neighbours >= 1) return 0.9;
  return 1;
}
