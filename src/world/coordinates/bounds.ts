/** Axis-aligned world bounds in the XZ plane (metres). */
export interface WorldBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function boundsWidth(b: WorldBounds): number {
  return b.maxX - b.minX;
}

export function boundsDepth(b: WorldBounds): number {
  return b.maxZ - b.minZ;
}

export function boundsCenter(b: WorldBounds): { x: number; z: number } {
  return { x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2 };
}

export function boundsContain(b: WorldBounds, x: number, z: number, margin = 0): boolean {
  return (
    x >= b.minX + margin &&
    x <= b.maxX - margin &&
    z >= b.minZ + margin &&
    z <= b.maxZ - margin
  );
}

/** Shrink bounds inward by margin on every side. */
export function boundsInset(b: WorldBounds, margin: number): WorldBounds {
  return {
    minX: b.minX + margin,
    maxX: b.maxX - margin,
    minZ: b.minZ + margin,
    maxZ: b.maxZ - margin,
  };
}
