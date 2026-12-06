import { describe, expect, it } from "vitest";
import type { WorldPoint3 } from "../../src/world/coordinates";
import {
  effectiveSpeed,
  polylineLength,
  sampleVehiclePolyline,
} from "../../src/simulation/vehicles/vehicle-movement";

const straight: WorldPoint3[] = [
  { x: 0, y: 0, z: 0 },
  { x: 0, y: 0, z: 10 },
];
const corner: WorldPoint3[] = [
  { x: 0, y: 0, z: 0 },
  { x: 0, y: 0, z: 10 },
  { x: 10, y: 0, z: 10 },
];

describe("vehicle polyline sampling", () => {
  it("measures 3D polyline length", () => {
    expect(polylineLength([]), "empty").toBe(0);
    expect(polylineLength([{ x: 0, y: 0, z: 0 }]), "single point").toBe(0);
    expect(polylineLength([{ x: 0, y: 0, z: 0 }, { x: 3, y: 0, z: 4 }]), "3-4-5").toBe(5);
    expect(polylineLength(straight), "straight").toBe(10);
    expect(polylineLength(corner), "corner").toBe(20);
  });

  it("returns a neutral sample for an empty polyline", () => {
    const sample = sampleVehiclePolyline([], 12);
    expect(sample.position).toEqual({ x: 0, y: 0, z: 0 });
    expect(sample.heading).toBe(0);
    expect(sample.segmentIndex).toBe(0);
    expect(sample.nearCorner).toBe(false);
  });

  it("returns the only point for a single-point polyline", () => {
    const sample = sampleVehiclePolyline([{ x: 7, y: 1, z: 2 }], 99);
    expect(sample.position).toEqual({ x: 7, y: 1, z: 2 });
    expect(sample.heading).toBe(0);
    expect(sample.nearCorner).toBe(false);
  });

  it("walks along a segment and faces its direction", () => {
    const mid = sampleVehiclePolyline(straight, 5);
    expect(mid.position.x).toBeCloseTo(0, 6);
    expect(mid.position.z).toBeCloseTo(5, 6);
    expect(mid.heading).toBeCloseTo(0, 6);
    expect(mid.segmentIndex).toBe(0);
    expect(mid.nearCorner, "five metres from both ends").toBe(false);

    const eastward = sampleVehiclePolyline([{ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }], 4);
    expect(eastward.position.x).toBeCloseTo(4, 6);
    expect(eastward.heading, "+x is half a turn").toBeCloseTo(Math.PI / 2, 6);
  });

  it("flags samples close to a polyline end", () => {
    expect(sampleVehiclePolyline(straight, 1).nearCorner).toBe(true);
    expect(sampleVehiclePolyline(straight, 9).nearCorner).toBe(true);
    expect(sampleVehiclePolyline(straight, 5).nearCorner).toBe(false);
    expect(sampleVehiclePolyline(straight, 1, 0.5).nearCorner).toBe(false);
    expect(sampleVehiclePolyline(straight, 5, 1).nearCorner).toBe(false);
  });

  it("clamps negative distances to the start", () => {
    const sample = sampleVehiclePolyline(straight, -8);
    expect(sample.position).toEqual({ x: 0, y: 0, z: 0 });
    expect(sample.nearCorner).toBe(true);
  });

  it("follows the active segment around a corner", () => {
    const sample = sampleVehiclePolyline(corner, 12);
    expect(sample.segmentIndex).toBe(1);
    expect(sample.position.z).toBeCloseTo(10, 6);
    expect(sample.position.x).toBeCloseTo(2, 6);
    expect(sample.heading).toBeCloseTo(Math.PI / 2, 6);
    expect(sample.nearCorner, "two metres past the corner").toBe(true);
    expect(sampleVehiclePolyline(corner, 5).segmentIndex).toBe(0);
  });

  it("stops at the last point past the end", () => {
    const sample = sampleVehiclePolyline(corner, 999);
    expect(sample.position).toEqual({ x: 10, y: 0, z: 10 });
    expect(sample.heading).toBeCloseTo(Math.PI / 2, 6);
    expect(sample.segmentIndex).toBe(1);
    expect(sample.nearCorner).toBe(false);
  });
});

describe("effective vehicle speed", () => {
  const base = { baseSpeed: 2, speedCap: 3, nearCorner: false, pedestrianAhead: 0, gapAhead: 100, vehicleLength: 4 };

  it("uses the slower of preset speed and edge cap", () => {
    expect(effectiveSpeed(base)).toBe(2);
    expect(effectiveSpeed({ ...base, speedCap: 1 })).toBe(1);
    expect(effectiveSpeed({ ...base, baseSpeed: 0.8 })).toBe(0.8);
  });

  it("brakes for corners", () => {
    expect(effectiveSpeed({ ...base, nearCorner: true })).toBeCloseTo(1.24, 6);
  });

  it("slows for one or two walkers and crawls through a crowd", () => {
    expect(effectiveSpeed({ ...base, pedestrianAhead: 1 })).toBeCloseTo(0.9, 6);
    expect(effectiveSpeed({ ...base, pedestrianAhead: 2 })).toBeCloseTo(0.9, 6);
    expect(effectiveSpeed({ ...base, pedestrianAhead: 3 })).toBeCloseTo(0.3, 6);
    expect(effectiveSpeed({ ...base, pedestrianAhead: 8 })).toBeCloseTo(0.3, 6);
  });

  it("keeps distance from the cart ahead", () => {
    const safeGap = 2.2 + 4 * 0.5;
    expect(effectiveSpeed({ ...base, gapAhead: safeGap + 1 })).toBe(2);
    expect(effectiveSpeed({ ...base, gapAhead: safeGap - 0.1 })).toBeCloseTo(0.5, 6);
    expect(effectiveSpeed({ ...base, gapAhead: safeGap * 0.55 - 0.01 }), "panic stop").toBe(0);
  });

  it("never returns a negative speed", () => {
    expect(effectiveSpeed({ ...base, baseSpeed: -3 })).toBe(0);
    expect(effectiveSpeed({ ...base, gapAhead: -10 })).toBe(0);
    expect(effectiveSpeed({ ...base, nearCorner: true, pedestrianAhead: 4 }), "corner + crowd").toBeCloseTo(0.186, 6);
  });
});
