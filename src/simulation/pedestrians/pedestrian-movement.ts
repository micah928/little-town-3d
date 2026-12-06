import type { WorldPoint3 } from "../../world/coordinates";

export interface PolylineSample {
  position: WorldPoint3;
  heading: number;
  /** Index of the segment the sample sits on. */
  segmentIndex: number;
  /** Walked distance at the start of that segment. */
  segmentStartDistance?: number;
}

export function polylineLength(points: WorldPoint3[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y, points[i].z - points[i - 1].z);
  }
  return total;
}

function segmentLength(points: readonly WorldPoint3[], index: number): number {
  const a = points[index];
  const b = points[index + 1];
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
}

function sampleSegment(points: readonly WorldPoint3[], index: number, startDistance: number, distance: number): PolylineSample {
  const a = points[index];
  const b = points[Math.min(index + 1, points.length - 1)];
  const segment = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  const t = segment < 1e-9 ? 0 : Math.min(1, Math.max(0, (distance - startDistance) / segment));
  return {
    position: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t },
    heading: Math.atan2(b.x - a.x, b.z - a.z),
    segmentIndex: index,
    segmentStartDistance: startDistance,
  };
}

/** Sample a polyline at a walked distance; clamps to both ends. */
export function sampleAtDistance(points: WorldPoint3[], distance: number): PolylineSample {
  if (points.length === 0) return { position: { x: 0, y: 0, z: 0 }, heading: 0, segmentIndex: 0, segmentStartDistance: 0 };
  if (points.length === 1) return { position: { ...points[0] }, heading: 0, segmentIndex: 0, segmentStartDistance: 0 };
  let remaining = Math.max(0, distance);
  for (let i = 1; i < points.length; i++) {
    const segment = segmentLength(points, i - 1);
    if (remaining <= segment || i === points.length - 1) {
      return sampleSegment(points, i - 1, Math.max(0, distance) - remaining, Math.max(0, distance));
    }
    remaining -= segment;
  }
  const last = points[points.length - 1];
  return { position: { ...last }, heading: 0, segmentIndex: points.length - 2, segmentStartDistance: Math.max(0, distance) };
}

/**
 * A walker only ever moves forward along its route, so remembering the segment
 * turns the two per-step samples from a scan of the whole polyline into a scan
 * of usually zero or one segment. Asking for an earlier distance rewinds once.
 */
export class PolylineCursor {
  private points: readonly WorldPoint3[] = [];
  private index = 0;
  private startDistance = 0;
  private rewinds = 0;

  reset(points: WorldPoint3[]): void {
    this.points = points;
    this.index = 0;
    this.startDistance = 0;
  }

  get rewindCount(): number {
    return this.rewinds;
  }

  sample(distance: number): PolylineSample {
    const points = this.points;
    if (points.length === 0) return { position: { x: 0, y: 0, z: 0 }, heading: 0, segmentIndex: 0, segmentStartDistance: 0 };
    if (points.length === 1) return { position: { ...points[0] }, heading: 0, segmentIndex: 0, segmentStartDistance: 0 };
    const target = Math.max(0, distance);
    if (target < this.startDistance) {
      this.index = 0;
      this.startDistance = 0;
      this.rewinds += 1;
    }
    while (this.index < points.length - 2 && target > this.startDistance + segmentLength(points, this.index)) {
      this.startDistance += segmentLength(points, this.index);
      this.index += 1;
    }
    return sampleSegment(points, this.index, this.startDistance, target);
  }
}
