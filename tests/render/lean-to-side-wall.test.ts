import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  ROOF_THICKNESS,
  buildLeanToSideWallGeometry,
  buildRoofGeometry,
  roofMetrics,
} from "../../src/render/traditional-buildings/roof-geometry";

const SPEC = { width: 9.85, depth: 7.88, rise: 2, eaves: 1.2, form: "lean-to" as const };

function position(geometry: THREE.BufferGeometry): THREE.BufferAttribute {
  const attribute = geometry.getAttribute("position");
  if (!(attribute instanceof THREE.BufferAttribute)) throw new Error("missing position");
  return attribute;
}

describe("lean-to side wall", () => {
  it("closes both sides of a single-slope roof between the wall top and roof underside", () => {
    const geometry = buildLeanToSideWallGeometry(SPEC);
    const values = position(geometry);
    expect(values.count).toBeGreaterThanOrEqual(6);
    expect(geometry.getAttribute("normal").count).toBe(values.count);

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < values.count; i++) {
      const x = values.getX(i);
      const y = values.getY(i);
      const z = values.getZ(i);
      expect(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)).toBe(true);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }

    expect(minX).toBeCloseTo(-(SPEC.width / 2 + 0.012), 5);
    expect(maxX).toBeCloseTo(SPEC.width / 2 + 0.012, 5);
    expect(minY).toBeCloseTo(0, 5);
    expect(maxY).toBeCloseTo(SPEC.rise - ROOF_THICKNESS, 5);
    expect(minZ).toBeCloseTo(-SPEC.depth / 2, 5);
    expect(maxZ).toBeCloseTo(SPEC.depth / 2, 5);
  });

  it("keeps the single-slope roof flush with the side walls", () => {
    const roof = buildRoofGeometry(SPEC);
    const values = position(roof);
    let maxAbsX = 0;
    for (let i = 0; i < values.count; i++) {
      maxAbsX = Math.max(maxAbsX, Math.abs(values.getX(i)));
    }
    expect(maxAbsX).toBeCloseTo(SPEC.width / 2, 5);
    expect(roofMetrics(SPEC).halfWidth).toBeCloseTo(SPEC.width / 2, 5);
    expect(roofMetrics(SPEC).halfDepth).toBeCloseTo(SPEC.depth / 2 + SPEC.eaves, 5);
  });

  it("leaves a front-top edge when the eave rises above the wall top", () => {
    const geometry = buildLeanToSideWallGeometry(SPEC);
    const values = position(geometry);
    const frontTop = (SPEC.rise * SPEC.eaves) / (SPEC.depth + SPEC.eaves) - ROOF_THICKNESS;
    expect(frontTop).toBeGreaterThan(0.01);
    let found = false;
    for (let i = 0; i < values.count; i++) {
      if (Math.abs(values.getZ(i) - SPEC.depth / 2) < 1e-5 && Math.abs(values.getY(i) - frontTop) < 1e-5) {
        found = true;
      }
    }
    expect(found).toBe(true);
  });
});
