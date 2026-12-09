import { describe, expect, it } from "vitest";
import {
  buildGableWallGeometry,
  buildRoofGeometry,
  ROOF_THICKNESS,
  roofUndersideAt,
  type RoofForm,
  type RoofSpec,
} from "../../src/render/traditional-buildings/roof-geometry";

const BASE: Omit<RoofSpec, "form"> = {
  width: 8,
  depth: 9,
  rise: 3,
  eaves: 1.1,
  gableOver: 0.5,
};

const FORMS: RoofForm[] = ["gable", "overhang", "hip", "lean-to"];

function vertices(geometry: ReturnType<typeof buildRoofGeometry>) {
  const attribute = geometry.getAttribute("position");
  const points: { x: number; y: number; z: number }[] = [];
  for (let i = 0; i < attribute.count; i++) {
    points.push({ x: attribute.getX(i), y: attribute.getY(i), z: attribute.getZ(i) });
  }
  return points;
}

describe("roof geometry", () => {
  it("builds a slab with a top surface and a matching underside for every form", () => {
    for (const form of FORMS) {
      const points = vertices(buildRoofGeometry({ ...BASE, form }));
      const maxY = Math.max(...points.map((p) => p.y));
      const minY = Math.min(...points.map((p) => p.y));
      expect(maxY).toBeCloseTo(BASE.rise, 5);
      expect(minY).toBeCloseTo(-ROOF_THICKNESS, 5);
    }
  });

  it("keeps a lean-to attached at the rear wall and overhanging only the street", () => {
    const points = vertices(buildRoofGeometry({ ...BASE, form: "lean-to" }));
    const minZ = Math.min(...points.map((p) => p.z));
    const maxZ = Math.max(...points.map((p) => p.z));
    expect(minZ).toBeCloseTo(-BASE.depth / 2, 5);
    expect(maxZ).toBeCloseTo(BASE.depth / 2 + BASE.eaves, 5);
    // Rear fascia closes the high edge from the slab top down through its thickness.
    const rear = points.filter((p) => Math.abs(p.z + BASE.depth / 2) < 1e-6);
    expect(rear.some((p) => Math.abs(p.y - BASE.rise) < 1e-6)).toBe(true);
    expect(rear.some((p) => Math.abs(p.y - (BASE.rise - ROOF_THICKNESS)) < 1e-6)).toBe(true);
  });

  it("overhangs a 悬山 roof past its gable walls at both ends", () => {
    const points = vertices(buildRoofGeometry({ ...BASE, form: "overhang" }));
    const maxX = Math.max(...points.map((p) => Math.abs(p.x)));
    expect(maxX).toBeCloseTo(BASE.width / 2 + BASE.eaves + (BASE.gableOver ?? 0), 5);
  });

  it("fills the gable triangle with a wall panel at the wall plane", () => {
    const points = vertices(buildGableWallGeometry({ ...BASE, form: "gable" }));
    expect(points.length).toBe(18);
    for (const point of points) {
      expect(Math.abs(Math.abs(point.x) - BASE.width / 2)).toBeLessThan(1e-6);
      expect(Math.abs(point.z)).toBeLessThanOrEqual(BASE.depth / 2 + 1e-6);
    }
    const apex = Math.max(...points.map((p) => p.y));
    expect(apex).toBeCloseTo(BASE.rise - ROOF_THICKNESS, 5);
    expect(Math.min(...points.map((p) => p.y))).toBe(0);
  });

  it("produces finite, non-zero normals", () => {
    for (const form of FORMS) {
      const geometry = buildRoofGeometry({ ...BASE, form });
      const normals = geometry.getAttribute("normal");
      for (let i = 0; i < normals.count; i++) {
        const length = Math.hypot(normals.getX(i), normals.getY(i), normals.getZ(i));
        expect(Number.isFinite(length)).toBe(true);
        expect(length).toBeGreaterThan(0.5);
      }
    }
  });
});

describe("roofUndersideAt", () => {
  const GABLE: RoofSpec = { width: 8, depth: 8, rise: 2, eaves: 1.2, form: "gable" };
  const CASES: RoofSpec[] = [
    GABLE,
    { ...GABLE, form: "overhang" },
    { ...GABLE, form: "hip" },
    { ...GABLE, form: "lean-to" },
  ];

  it("lifts the underside above the base plane inside the eave", () => {
    for (const spec of CASES) {
      const halfDepth = spec.depth / 2 + spec.eaves;
      expect(roofUndersideAt(spec, 0, halfDepth)).toBeCloseTo(0, 6);
      expect(roofUndersideAt(spec, 0, 0)).toBeGreaterThan(0);
      const inside = roofUndersideAt(spec, 1.5, 1.5);
      expect(inside).toBeGreaterThan(0);
      expect(Number.isFinite(inside)).toBe(true);
    }
  });

  it("reports a ridge-side underside 0.241 m above the eave post head", () => {
    // A post at z = depth/2 - 0.05 has its head on the base plane, so this is
    // the void the audit measured under the slab.
    expect(roofUndersideAt(GABLE, 0, 4 - 0.05)).toBeCloseTo(0.241, 3);
  });

  it("drops to the eave corner on a hip end but keeps the ridge height mid-span", () => {
    const hip: RoofSpec = { ...GABLE, form: "hip" };
    const halfWidth = hip.width / 2 + hip.eaves;
    expect(roofUndersideAt(hip, halfWidth, 0)).toBeCloseTo(0, 6);
    expect(roofUndersideAt(hip, 0, 0)).toBeCloseTo(hip.rise - ROOF_THICKNESS, 6);
  });

  it("rises from the low eave to the rear wall on a lean-to", () => {
    const lean: RoofSpec = { ...GABLE, form: "lean-to" };
    const low = roofUndersideAt(lean, 0, lean.depth / 2 + lean.eaves);
    const high = roofUndersideAt(lean, 0, -lean.depth / 2);
    expect(low).toBeCloseTo(0, 6);
    expect(high).toBeGreaterThan(low);
    expect(high).toBeCloseTo(lean.rise - ROOF_THICKNESS, 6);
  });
});
