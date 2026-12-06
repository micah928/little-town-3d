import type { WorldPoint3 } from "../../world/coordinates";

export function polylineLength(points: WorldPoint3[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]!;
    const b = points[i]!;
    total += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }
  return total;
}

export interface PolylineSample {
  position: WorldPoint3;
  heading: number;
  segmentIndex: number;
  /** True when the sample sits within `turnRadius` of a polyline corner. */
  nearCorner: boolean;
}

function headingBetween(a: WorldPoint3, b: WorldPoint3): number {
  return Math.atan2(b.x - a.x, b.z - a.z);
}

/**
 * Position at `distance` metres along the polyline. Heading follows the active
 * segment, so a vehicle always faces the road it is driving on.
 */
export function sampleVehiclePolyline(points: WorldPoint3[], distance: number, turnRadius = 2.5): PolylineSample {
  if (points.length === 0) {
    return { position: { x: 0, y: 0, z: 0 }, heading: 0, segmentIndex: 0, nearCorner: false };
  }
  if (points.length === 1) {
    return { position: { ...points[0]! }, heading: 0, segmentIndex: 0, nearCorner: false };
  }
  let covered = 0;
  const clamped = Math.max(0, distance);
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const segment = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (covered + segment >= clamped) {
      const t = segment <= 1e-9 ? 0 : (clamped - covered) / segment;
      const position = {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        z: a.z + (b.z - a.z) * t,
      };
      const nearCorner = clamped - covered < turnRadius || covered + segment - clamped < turnRadius;
      return { position, heading: headingBetween(a, b), segmentIndex: i - 1, nearCorner };
    }
    covered += segment;
  }
  const last = points[points.length - 1]!;
  const previous = points[points.length - 2]!;
  return { position: { ...last }, heading: headingBetween(previous, last), segmentIndex: points.length - 2, nearCorner: false };
}

/** Vehicle speed for this step: preset speed, edge cap and a corner brake. */
export function effectiveSpeed(input: {
  baseSpeed: number;
  speedCap: number;
  nearCorner: boolean;
  pedestrianAhead: number;
  gapAhead: number;
  vehicleLength: number;
}): number {
  let speed = Math.min(input.baseSpeed, input.speedCap);
  if (input.nearCorner) speed *= 0.62;
  if (input.pedestrianAhead > 0) speed *= input.pedestrianAhead > 2 ? 0.15 : 0.45;
  const safeGap = 2.2 + input.vehicleLength * 0.5;
  if (input.gapAhead < safeGap) speed *= 0.25;
  if (input.gapAhead < safeGap * 0.55) speed = 0;
  return Math.max(0, speed);
}
