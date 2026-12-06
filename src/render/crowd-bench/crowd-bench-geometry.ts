import * as THREE from "three";
import { PEDESTRIAN_COLORS, PEDESTRIAN_PARTS, PEDESTRIAN_RIG } from "../people/pedestrian-parts";

/**
 * Every part of one walker baked into a single buffer. Limbs carry the pivot and
 * the stride angle the vertex shader rotates them by, so a whole person is one
 * instanced draw instead of nine. Colours are per vertex; the instanced tint
 * multiplies them so hundreds of people still differ.
 */
export interface WalkerGeometryStats {
  parts: number;
  vertices: number;
  triangles: number;
}

export interface WalkerGeometry {
  geometry: THREE.BufferGeometry;
  stats: WalkerGeometryStats;
}

/**
 * Where a part sits on the rig. Limbs are authored hanging from their own origin,
 * so a pivot both translates them into place and serves as the swing centre; the
 * head and cap are authored at the origin and only need the translation.
 */
function pivotFor(part: string, side: number): { x: number; y: number } | null {
  if (part === "legs" || part === "shoes") {
    return { x: side * PEDESTRIAN_RIG.hipX, y: PEDESTRIAN_RIG.hipY };
  }
  if (part === "arms") return { x: side * PEDESTRIAN_RIG.shoulderX, y: PEDESTRIAN_RIG.shoulderY };
  if (part === "head") return { x: 0, y: PEDESTRIAN_RIG.headY };
  if (part === "headwear") return { x: 0, y: PEDESTRIAN_RIG.headwearY };
  return null;
}

/** Legs swing forward on the same side the arm swings back. */
function angleFor(part: string, side: number): number {
  if (part === "legs" || part === "shoes") return side * 0.55;
  if (part === "arms") return -side * 0.45;
  return 0;
}

export function buildWalkerGeometry(): WalkerGeometry {
  const palette = PEDESTRIAN_COLORS.resident;
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const pivots: number[] = [];
  const angles: number[] = [];
  let baked = 0;

  for (const spec of PEDESTRIAN_PARTS) {
    // The shoulder pole is a per-preset accessory; one merged body carries none.
    if (spec.id === "burden") continue;
    const source = spec.geometry.index ? spec.geometry.toNonIndexed() : spec.geometry;
    const position = source.getAttribute("position") as THREE.BufferAttribute;
    const normal = source.getAttribute("normal") as THREE.BufferAttribute;
    const color = palette[spec.colorSlot];
    const sides = spec.instancesPerPerson === 2 ? [-1, 1] : [0];
    for (const side of sides) {
      const pivot = pivotFor(spec.id, side);
      for (let i = 0; i < position.count; i++) {
        positions.push(position.getX(i), position.getY(i), position.getZ(i));
        normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
        colors.push(color.r, color.g, color.b);
        pivots.push(pivot ? pivot.x : 0, pivot ? pivot.y : 0, 0);
        angles.push(angleFor(spec.id, side));
      }
    }
    if (source !== spec.geometry) source.dispose();
    baked += 1;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("aPartColor", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("aPivot", new THREE.Float32BufferAttribute(pivots, 3));
  geometry.setAttribute("aAngle", new THREE.Float32BufferAttribute(angles, 1));
  geometry.computeBoundingSphere();
  return {
    geometry,
    stats: { parts: baked, vertices: positions.length / 3, triangles: positions.length / 9 },
  };
}
