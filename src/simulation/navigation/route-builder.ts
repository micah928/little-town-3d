import type { NavigationPath, PathSuccess } from "./pathfinding-types";

let routeSequence = 0;

export interface RouteBuildInput {
  residentId: string;
  startLocationId: string;
  targetLocationId: string;
  /** Metres per second taken from the resident preset. */
  speed: number;
}

export function buildNavigationPath(result: PathSuccess, input: RouteBuildInput): NavigationPath {
  routeSequence += 1;
  return {
    id: `path-${String(routeSequence).padStart(5, "0")}`,
    residentId: input.residentId,
    startLocationId: input.startLocationId,
    targetLocationId: input.targetLocationId,
    nodeIds: [...result.nodeIds],
    edgeIds: [...result.edgeIds],
    points: result.points.map((point) => ({ ...point })),
    totalDistance: result.totalDistance,
    estimatedTravelSeconds: travelSeconds(result.totalDistance, input.speed),
  };
}

export function travelSeconds(distance: number, speed: number): number {
  if (speed <= 0) return Number.POSITIVE_INFINITY;
  return distance / speed;
}

export function resetRouteSequence(): void {
  routeSequence = 0;
}

/** Trim a route to the part that is still ahead of a pedestrian (used after a rerun). */
export function remainingPoints(path: NavigationPath, travelledDistance: number): NavigationPath["points"] {
  const points: NavigationPath["points"] = [];
  let walked = 0;
  for (let i = 1; i < path.points.length; i++) {
    const a = path.points[i - 1];
    const b = path.points[i];
    const segment = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (walked + segment <= travelledDistance) {
      walked += segment;
      continue;
    }
    const t = segment < 1e-9 ? 0 : Math.max(0, (travelledDistance - walked) / segment);
    points.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
    for (let j = i; j < path.points.length; j++) points.push({ ...path.points[j] });
    return points;
  }
  const last = path.points[path.points.length - 1];
  return last ? [{ ...last }] : [];
}
