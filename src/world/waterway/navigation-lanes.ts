import type { WorldPoint3 } from "../coordinates";

/** Boats keep to the right of the channel centreline. */
export function laneOffset(width: number): number {
  return Math.max(1.2, width * 0.24);
}

/**
 * Shifts a polyline sideways so a boat hull does not straddle the centreline.
 * Positive offsets move to the right of travel.
 */
export function lanePoints(points: WorldPoint3[], offset: number): WorldPoint3[] {
  if (points.length < 2) return points.map((point) => ({ ...point }));
  const shifted: WorldPoint3[] = [];
  for (let i = 0; i < points.length; i += 1) {
    const previous = points[Math.max(0, i - 1)]!;
    const next = points[Math.min(points.length - 1, i + 1)]!;
    const dx = next.x - previous.x;
    const dz = next.z - previous.z;
    const length = Math.hypot(dx, dz) || 1;
    const rightX = dz / length;
    const rightZ = -dx / length;
    const point = points[i]!;
    shifted.push({ x: point.x + rightX * offset, y: point.y, z: point.z + rightZ * offset });
  }
  return shifted;
}

/** True when two lanes of opposite direction would overlap. */
export function laneOverlap(width: number): boolean {
  return width < laneOffset(width) * 2 + 1.6;
}
