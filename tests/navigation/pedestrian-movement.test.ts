import { describe, expect, it } from "vitest";
import type { WorldPoint3 } from "../../src/world/coordinates";
import { polylineLength, sampleAtDistance } from "../../src/simulation/pedestrians/pedestrian-movement";

function point(x: number, y: number, z: number): WorldPoint3 {
  return { x, y, z };
}

const straight = [point(0, 0, 0), point(0, 0, 10)];
const corner = [point(0, 0, 0), point(0, 0, 10), point(10, 0, 10)];

describe("pedestrian movement sampling", () => {
  it("measures polyline length", () => {
    expect(polylineLength([]), "empty").toBe(0);
    expect(polylineLength([point(1, 2, 3)]), "single point").toBe(0);
    expect(polylineLength(straight), "straight").toBe(10);
    expect(polylineLength(corner), "corner").toBe(20);
  });

  it("clamps a sample before the start to the first point", () => {
    const sample = sampleAtDistance(straight, -25);
    expect(sample.position, "clamped position").toEqual(point(0, 0, 0));
    expect(sample.segmentIndex, "segment index").toBe(0);
    expect(sample.heading, "heading").toBe(0);
  });

  it("clamps a sample past the end to the last point", () => {
    const sample = sampleAtDistance(straight, 25);
    expect(sample.position, "clamped position").toEqual(point(0, 0, 10));
    expect(sample.segmentIndex, "segment index").toBe(0);
    expect(sample.heading, "heading").toBe(0);
  });

  it("samples the midpoint with the segment heading", () => {
    const sample = sampleAtDistance(straight, 5);
    expect(sample.position.x, "x").toBeCloseTo(0, 9);
    expect(sample.position.z, "z").toBeCloseTo(5, 9);
    expect(sample.heading, "heading along +z").toBeCloseTo(0, 9);
    expect(sample.segmentIndex, "segment index").toBe(0);
  });

  it("turns the heading across a corner", () => {
    const before = sampleAtDistance(corner, 5);
    const after = sampleAtDistance(corner, 12);
    expect(before.heading, "heading on the first leg").toBeCloseTo(0, 9);
    expect(after.segmentIndex, "segment index on the second leg").toBe(1);
    expect(after.position.x, "x past the corner").toBeCloseTo(2, 9);
    expect(after.position.z, "z past the corner").toBeCloseTo(10, 9);
    expect(after.heading, "heading along +x").toBeCloseTo(Math.PI / 2, 9);
  });

  it("matches every segment direction at its midpoint", () => {
    const path = [point(0, 0, 0), point(5, 0, 0), point(5, 0, 5), point(0, 0, 5)];
    let walked = 0;
    for (let i = 1; i < path.length; i += 1) {
      const a = path[i - 1];
      const b = path[i];
      const length = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      const sample = sampleAtDistance(path, walked + length / 2);
      const expected = Math.atan2(b.x - a.x, b.z - a.z);
      expect(sample.segmentIndex, "segment index at " + (walked + length / 2)).toBe(i - 1);
      expect(sample.heading, "heading at segment " + (i - 1)).toBeCloseTo(expected, 9);
      walked += length;
    }
  });

  it("returns finite numbers for out-of-range distances", () => {
    for (const distance of [-1000, -0.5, 1e6, Number.MAX_SAFE_INTEGER]) {
      const sample = sampleAtDistance(corner, distance);
      expect(Number.isFinite(sample.position.x), "finite x at " + distance).toBe(true);
      expect(Number.isFinite(sample.position.y), "finite y at " + distance).toBe(true);
      expect(Number.isFinite(sample.position.z), "finite z at " + distance).toBe(true);
      expect(Number.isFinite(sample.heading), "finite heading at " + distance).toBe(true);
      expect(sample.position.x, "x inside the polyline at " + distance).toBeGreaterThanOrEqual(0);
      expect(sample.position.x, "x inside the polyline at " + distance).toBeLessThanOrEqual(10);
      expect(sample.position.z, "z inside the polyline at " + distance).toBeGreaterThanOrEqual(0);
      expect(sample.position.z, "z inside the polyline at " + distance).toBeLessThanOrEqual(10);
    }
  });

  it("handles empty and single-point polylines", () => {
    const empty = sampleAtDistance([], 5);
    expect(empty.position, "empty position").toEqual(point(0, 0, 0));
    expect(empty.heading, "empty heading").toBe(0);
    expect(empty.segmentIndex, "empty segment").toBe(0);
    const single = sampleAtDistance([point(2, 3, 4)], 5);
    expect(single.position, "single position").toEqual(point(2, 3, 4));
    expect(single.heading, "single heading").toBe(0);
  });
});
