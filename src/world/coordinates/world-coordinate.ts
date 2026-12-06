/**
 * World coordinate system.
 *
 * Right-handed, Y-up, metres. X = east, Z = south, origin at town centre.
 * All world data uses these coordinates directly; no per-module reinterpretation.
 */

export interface WorldPoint2 {
  x: number;
  z: number;
}

export interface WorldPoint3 {
  x: number;
  y: number;
  z: number;
}

export function p2(x: number, z: number): WorldPoint2 {
  return { x, z };
}

export function p3(x: number, y: number, z: number): WorldPoint3 {
  return { x, y, z };
}

/** Convert a 2D world point to a 3D point at a given height. */
export function lift(p: WorldPoint2, y = 0): WorldPoint3 {
  return { x: p.x, y, z: p.z };
}
