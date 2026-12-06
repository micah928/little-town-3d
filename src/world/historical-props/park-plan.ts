import type { TownBlock } from "../types";
import { pointToSegment, polygonCentroid } from "../coordinates";

/** One walkable park path; every point is in world XZ metres. */
export interface ParkPathLine {
  points: { x: number; z: number }[];
  width: number;
}

/**
 * A sampled ring plus two crossing walks. The ring is deliberately wavy so the
 * park does not read as a racetrack, while the crosses give a visitor a way in
 * from either side. Used by both the prop placer and the ground renderer, so
 * the clear corridor and the drawn path cannot drift apart.
 */
export function parkPathLines(block: Pick<TownBlock, "polygon" | "area">): ParkPathLine[] {
  const centre = polygonCentroid(block.polygon);
  const radius = Math.min(19, Math.max(10, Math.sqrt(block.area) * 0.27));
  const ring: { x: number; z: number }[] = [];
  const steps = 28;
  for (let i = 0; i <= steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2;
    const wobble = 1 + Math.sin(angle * 3 + block.area) * 0.06;
    ring.push({ x: centre.x + Math.cos(angle) * radius * wobble, z: centre.z + Math.sin(angle) * radius * wobble });
  }
  const arm = radius * 1.28;
  return [
    { points: ring, width: 2.8 },
    { points: [{ x: centre.x - arm, z: centre.z }, { x: centre.x + arm, z: centre.z }], width: 2.6 },
    { points: [{ x: centre.x, z: centre.z - arm }, { x: centre.x, z: centre.z + arm }], width: 2.6 },
  ];
}

/** Distance to the nearest path centreline, used to keep trunks off the walk. */
export function distanceToParkPaths(x: number, z: number, lines: readonly ParkPathLine[]): number {
  let min = Infinity;
  const point = { x, z };
  for (const line of lines) {
    for (let i = 0; i < line.points.length - 1; i += 1) {
      min = Math.min(min, pointToSegment(point, line.points[i], line.points[i + 1]));
    }
  }
  return min;
}
