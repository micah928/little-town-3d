import type { WorldPoint2 } from "./world-coordinate";
import type { WorldBounds } from "./bounds";

/** Signed area (shoelace). Positive = counter-clockwise in XZ. */
export function polygonArea(poly: WorldPoint2[]): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a.x * b.z - b.x * a.z;
  }
  return sum / 2;
}

export function polygonAbsArea(poly: WorldPoint2[]): number {
  return Math.abs(polygonArea(poly));
}

export function polygonCentroid(poly: WorldPoint2[]): WorldPoint2 {
  let cx = 0;
  let cz = 0;
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const cross = p.x * q.z - q.x * p.z;
    a += cross;
    cx += (p.x + q.x) * cross;
    cz += (p.z + q.z) * cross;
  }
  if (Math.abs(a) < 1e-9) {
    // Degenerate: fall back to vertex average
    const n = poly.length || 1;
    return {
      x: poly.reduce((s, v) => s + v.x, 0) / n,
      z: poly.reduce((s, v) => s + v.z, 0) / n,
    };
  }
  a *= 3;
  return { x: cx / a, z: cz / a };
}

export function pointInPolygon(pt: WorldPoint2, poly: WorldPoint2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const pi = poly[i];
    const pj = poly[j];
    const intersects =
      pi.z > pt.z !== pj.z > pt.z &&
      pt.x < ((pj.x - pi.x) * (pt.z - pi.z)) / (pj.z - pi.z) + pi.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function rectContains(r: WorldBounds, x: number, z: number): boolean {
  return x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;
}

export function rectIntersect(a: WorldBounds, b: WorldBounds): boolean {
  return (
    a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ
  );
}

/** Minimum distance from point to a polygon edge (not interior). */
export function distanceToPolygonEdge(pt: WorldPoint2, poly: WorldPoint2[]): number {
  let min = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    min = Math.min(min, pointToSegment(pt, a, b));
  }
  return min;
}

export function pointToSegment(p: WorldPoint2, a: WorldPoint2, b: WorldPoint2): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-12) return Math.hypot(p.x - a.x, p.z - a.z);
  let t = ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = a.x + t * dx;
  const cz = a.z + t * dz;
  return Math.hypot(p.x - cx, p.z - cz);
}

/** True if every vertex of poly is inside bounds (with optional margin). */
export function polygonWithinBounds(poly: WorldPoint2[], b: WorldBounds, margin = 0): boolean {
  return poly.every((v) =>
    v.x >= b.minX + margin && v.x <= b.maxX - margin &&
    v.z >= b.minZ + margin && v.z <= b.maxZ - margin
  );
}

/** Ensure counter-clockwise orientation (positive area). */
export function ensureCCW(poly: WorldPoint2[]): WorldPoint2[] {
  return polygonArea(poly) < 0 ? [...poly].reverse() : [...poly];
}
