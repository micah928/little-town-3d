import { describe, expect, it } from "vitest";
import { PolylineCursor, polylineLength, sampleAtDistance } from "../../src/simulation/pedestrians/pedestrian-movement";
import type { WorldPoint3 } from "../../src/world/coordinates";

const PATH: WorldPoint3[] = [
  { x: 0, y: 0, z: 0 },
  { x: 10, y: 0, z: 0 },
  { x: 10, y: 0, z: 10 },
  { x: 2, y: 0, z: 14 },
  { x: -6, y: 0, z: 14 },
];
const TOTAL = polylineLength(PATH);

describe("forward polyline cursor", () => {
  it("matches the stateless sampler at every distance", () => {
    const cursor = new PolylineCursor();
    cursor.reset(PATH);
    for (let distance = 0; distance <= TOTAL + 4; distance += 0.37) {
      const expected = sampleAtDistance(PATH, distance);
      const actual = cursor.sample(distance);
      expect(actual.position.x, "x at " + distance).toBeCloseTo(expected.position.x, 9);
      expect(actual.position.z, "z at " + distance).toBeCloseTo(expected.position.z, 9);
      expect(actual.heading, "heading at " + distance).toBeCloseTo(expected.heading, 9);
      expect(actual.segmentIndex, "segment at " + distance).toBe(expected.segmentIndex);
      expect(actual.segmentStartDistance, "segment start at " + distance).toBeCloseTo(
        expected.segmentStartDistance ?? 0,
        9,
      );
    }
    expect(cursor.rewindCount, "a forward walk never rewinds").toBe(0);
  });

  it("rewinds once when asked for an earlier distance", () => {
    const cursor = new PolylineCursor();
    cursor.reset(PATH);
    const late = cursor.sample(TOTAL - 2);
    const early = cursor.sample(5);
    const expected = sampleAtDistance(PATH, 5);
    expect(late.segmentIndex).toBeGreaterThan(0);
    expect(early.position.x).toBeCloseTo(expected.position.x, 9);
    expect(early.position.z).toBeCloseTo(expected.position.z, 9);
    expect(early.segmentIndex).toBe(expected.segmentIndex);
    expect(cursor.rewindCount).toBe(1);
  });

  it("keeps the segment start distance a walker reports to the UI", () => {
    const cursor = new PolylineCursor();
    cursor.reset(PATH);
    const corner = cursor.sample(10);
    expect(corner.segmentIndex, "corner sits on the first segment").toBe(0);
    expect(corner.segmentStartDistance).toBeCloseTo(0, 9);
    const afterCorner = cursor.sample(13);
    expect(afterCorner.segmentIndex).toBe(1);
    expect(afterCorner.segmentStartDistance).toBeCloseTo(10, 9);
  });

  it("clamps at both ends and tolerates degenerate routes", () => {
    const cursor = new PolylineCursor();
    cursor.reset(PATH);
    const before = cursor.sample(-20);
    expect(before.position.x).toBeCloseTo(0, 9);
    expect(before.position.z).toBeCloseTo(0, 9);
    const after = cursor.sample(TOTAL + 30);
    expect(after.position.x).toBeCloseTo(-6, 9);
    expect(after.position.z).toBeCloseTo(14, 9);

    const empty = new PolylineCursor();
    empty.reset([]);
    expect(empty.sample(5).position).toEqual({ x: 0, y: 0, z: 0 });

    const single = new PolylineCursor();
    single.reset([{ x: 2, y: 3, z: 4 }]);
    expect(single.sample(5).position).toEqual({ x: 2, y: 3, z: 4 });
  });
});
