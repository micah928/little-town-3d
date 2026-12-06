import { describe, it, expect } from "vitest";
import {
  polygonArea,
  polygonAbsArea,
  polygonCentroid,
  pointInPolygon,
  ensureCCW,
  polygonWithinBounds,
  distanceToPolygonEdge,
} from "../../src/world/coordinates/coordinate-utils";
import { boundsContain, boundsInset, boundsWidth, boundsDepth } from "../../src/world/coordinates/bounds";

const square = [
  { x: 0, z: 0 },
  { x: 10, z: 0 },
  { x: 10, z: 10 },
  { x: 0, z: 10 },
];

describe("coordinates", () => {
  it("polygonArea computes shoelace area", () => {
    expect(polygonAbsArea(square)).toBeCloseTo(100, 5);
  });

  it("ensureCCW normalises orientation", () => {
    const ccw = ensureCCW([...square].reverse());
    expect(polygonArea(ccw)).toBeGreaterThan(0);
  });

  it("polygonCentroid for a square is the centre", () => {
    const c = polygonCentroid(square);
    expect(c.x).toBeCloseTo(5);
    expect(c.z).toBeCloseTo(5);
  });

  it("pointInPolygon works for interior and exterior", () => {
    expect(pointInPolygon({ x: 5, z: 5 }, square)).toBe(true);
    expect(pointInPolygon({ x: 15, z: 5 }, square)).toBe(false);
  });

  it("boundsContain respects margin", () => {
    const b = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };
    expect(boundsContain(b, 0, 0)).toBe(true);
    expect(boundsContain(b, 11, 0)).toBe(false);
    expect(boundsContain(b, 9.5, 0, 1)).toBe(false);
    expect(boundsContain(b, 9, 0, 1)).toBe(true);
  });

  it("boundsInset shrinks by margin", () => {
    const b = { minX: 0, maxX: 100, minZ: 0, maxZ: 100 };
    const inset = boundsInset(b, 10);
    expect(boundsWidth(inset)).toBe(80);
    expect(boundsDepth(inset)).toBe(80);
  });

  it("polygonWithinBounds", () => {
    const b = { minX: -20, maxX: 20, minZ: -20, maxZ: 20 };
    expect(polygonWithinBounds(square, b)).toBe(true);
    expect(polygonWithinBounds([{ x: 25, z: 0 }, { x: 30, z: 0 }, { x: 25, z: 5 }], b)).toBe(false);
  });

  it("distanceToPolygonEdge", () => {
    const d = distanceToPolygonEdge({ x: 5, z: -3 }, square);
    expect(d).toBeCloseTo(3, 5);
  });

  it("centroid on degenerate polygon stays finite", () => {
    const c = polygonCentroid([{ x: 0, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 0 }]);
    expect(Number.isFinite(c.x)).toBe(true);
    expect(Number.isFinite(c.z)).toBe(true);
  });
});
