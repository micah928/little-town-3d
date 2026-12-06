import type { WorldPoint2 } from "../coordinates";
import type { RiverSystem } from "../types";

/** Linear interpolation of the river centre-line at a given x. */
export function riverCenterAtX(river: RiverSystem, x: number): WorldPoint2 {
  const pts = river.centerline;
  if (x <= pts[0].x) return pts[0];
  if (x >= pts[pts.length - 1].x) return pts[pts.length - 1];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (x >= a.x && x <= b.x) {
      const t = (x - a.x) / (b.x - a.x || 1);
      return { x, z: a.z + (b.z - a.z) * t };
    }
  }
  return pts[pts.length - 1];
}

/** Unit normal (pointing to +z side) of the centre-line at a given x. */
export function riverNormalAtX(river: RiverSystem, x: number): WorldPoint2 {
  const h = 0.5;
  const a = riverCenterAtX(river, x - h);
  const b = riverCenterAtX(river, x + h);
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz) || 1;
  return { x: -dz / len, z: dx / len };
}

export function distanceToPolyline(p: WorldPoint2, pts: WorldPoint2[]): number {
  let min = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len2 = dx * dx + dz * dz;
    let t = len2 > 1e-9 ? ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const d = Math.hypot(p.x - (a.x + t * dx), p.z - (a.z + t * dz));
    if (d < min) min = d;
  }
  return min;
}

export function riverDistance(river: RiverSystem, p: WorldPoint2): number {
  return distanceToPolyline(p, river.centerline);
}

/** Half-width of the full corridor: water plus both banks. */
export function riverHalfCorridor(river: RiverSystem): number {
  return river.width / 2 + river.bankWidth;
}

export function isInRiverCorridor(river: RiverSystem, p: WorldPoint2, margin = 0): boolean {
  return riverDistance(river, p) < riverHalfCorridor(river) + margin;
}

/** Water-surface polygon: left bank forward, right bank backward. */
export function riverCorridorPolygon(river: RiverSystem, extraHalfWidth = 0): WorldPoint2[] {
  const half = river.width / 2 + extraHalfWidth;
  const left: WorldPoint2[] = [];
  const right: WorldPoint2[] = [];
  for (const p of river.centerline) {
    const n = riverNormalAtX(river, p.x);
    left.push({ x: p.x + n.x * half, z: p.z + n.z * half });
    right.push({ x: p.x - n.x * half, z: p.z - n.z * half });
  }
  return [...left, ...right.reverse()];
}

/** Ribbon between the water edge and the outer bank edge, one side only. */
export function riverBankStrip(
  river: RiverSystem,
  side: 1 | -1,
  innerHalf: number,
  outerHalf: number
): WorldPoint2[] {
  const inner: WorldPoint2[] = [];
  const outer: WorldPoint2[] = [];
  for (const p of river.centerline) {
    const n = riverNormalAtX(river, p.x);
    inner.push({ x: p.x + n.x * innerHalf * side, z: p.z + n.z * innerHalf * side });
    outer.push({ x: p.x + n.x * outerHalf * side, z: p.z + n.z * outerHalf * side });
  }
  return [...inner, ...outer.reverse()];
}

/**
 * Where a straight vertical road at x enters and leaves the river corridor.
 * Returns null when the road does not touch the corridor.
 */
export function corridorZRangeAtX(
  river: RiverSystem,
  x: number,
  margin = 0
): { min: number; max: number } | null {
  const c = riverCenterAtX(river, x);
  const half = riverHalfCorridor(river) + margin;
  if (Math.abs(c.z) > half) {
    // Corridor may still be off in z only if the whole town is far from it.
    return null;
  }
  const n = riverNormalAtX(river, x);
  const cos = Math.abs(n.z) || 1e-3;
  const dz = half / cos;
  return { min: c.z - dz, max: c.z + dz };
}
