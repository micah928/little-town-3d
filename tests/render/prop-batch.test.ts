import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { cityConfig } from "../../src/world/city-scale";
import { generateTown } from "../../src/world/generation";
import type { TownProp } from "../../src/world/types";
import { venueDressingFor } from "../../src/world/venues/venue-plan-cache";
import { planPropBatches, propBaseHeight, PROP_OPAQUE_KEY } from "../../src/render/historical-props/prop-batch";
import { propParts } from "../../src/render/historical-props/prop-parts";

// Same seed as the measured build (?seed=4242) so the counts pin the production scene.
const world = generateTown({ config: cityConfig("stage7", { seed: "4242" }) });
const venueProps = venueDressingFor(world).props;

function trianglesOf(item: TownProp): number {
  return propParts(item.kind, item.species).filter((part) => part.role !== "snow").reduce((sum, part) => {
    const index = part.geometry.getIndex();
    const count = index ? index.count : part.geometry.getAttribute("position").count;
    return sum + count / 3;
  }, 0);
}

function prop(kind: TownProp["kind"], overrides: Partial<TownProp> = {}): TownProp {
  return {
    id: `test-${kind}`,
    kind,
    position: { x: 0, y: 0, z: 0 },
    rotation: 0,
    scale: 1,
    ...overrides,
  };
}

describe("planPropBatches", () => {
  it("collapses the street props into a handful of draw calls", () => {
    const batches = planPropBatches(venueProps);
    expect(venueProps.length).toBeGreaterThan(700);
    expect(batches.length).toBeLessThanOrEqual(8);
    expect(batches.filter((batch) => batch.key === PROP_OPAQUE_KEY)).toHaveLength(1);
    expect(planPropBatches(world.props)).toHaveLength(1);
  });

  it("draws exactly the triangles the per-instance mesh drew", () => {
    const perKind = new Map<string, number>();
    for (const item of venueProps) {
      if (!perKind.has(item.id)) perKind.set(item.id, trianglesOf(item));
    }
    const expected = venueProps.reduce((sum, item) => sum + (perKind.get(item.id) ?? 0), 0);
    const drawn = planPropBatches(venueProps).reduce((sum, batch) => sum + batch.triangles, 0);
    expect(drawn).toBe(expected);
    // Winter branch geometry is part of the tree kind, so every tree draws it;
    // the crown hides it in the other seasons. Two-crown deciduous silhouettes
    // keep the five species readable at 37152 triangles, so the denser park
    // forest still lives in the same opaque batch.
    expect(drawn).toBe(37152);
  });

  it("batches a flower bed into one opaque draw call", () => {
    const parts = propParts("flower-bed");
    expect(parts).toHaveLength(6);
    expect(parts.every((part) => part.geometry.getAttribute("position").count > 0)).toBe(true);
    const batches = planPropBatches([prop("flower-bed")]);
    expect(batches).toHaveLength(1);
    expect(batches[0].key).toBe(PROP_OPAQUE_KEY);
    expect(batches[0].triangles).toBe(trianglesOf(prop("flower-bed")));
    expect(batches[0].geometry.getAttribute("color").count).toBe(
      batches[0].geometry.getAttribute("position").count
    );
  });

  it("carries each part colour on the vertices", () => {
    const batches = planPropBatches([prop("crate")]);
    expect(batches).toHaveLength(1);
    const [batch] = batches;
    expect(batch.key).toBe(PROP_OPAQUE_KEY);
    expect(batch.vertexColors).toBe(true);
    expect(batch.color).toBe("#ffffff");
    const colour = batch.geometry.getAttribute("color");
    const tint = new THREE.Color(propParts("crate")[0].color);
    expect(colour.count).toBe(batch.geometry.getAttribute("position").count);
    for (let i = 0; i < colour.count; i += 1) {
      expect(colour.getX(i)).toBeCloseTo(tint.r, 6);
      expect(colour.getY(i)).toBeCloseTo(tint.g, 6);
      expect(colour.getZ(i)).toBeCloseTo(tint.b, 6);
    }
  });

  it("places geometry exactly where the instance matrix did", () => {
    const plank = prop("plank", { position: { x: 2, y: 0.5, z: -1 }, rotation: Math.PI / 2, scale: 2 });
    const [part] = propParts("plank");
    const [batch] = planPropBatches([plank]);
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(plank.position.x, plank.position.y + propBaseHeight("plank") + (part.y ?? 0), plank.position.z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), plank.rotation),
      new THREE.Vector3(plank.scale, plank.scale, plank.scale)
    );
    const reference = part.geometry.clone().applyMatrix4(matrix).toNonIndexed();
    const refPositions = reference.getAttribute("position");
    const merged = batch.geometry.getAttribute("position");
    expect(merged.count).toBe(refPositions.count);
    for (let i = 0; i < merged.count; i += 1) {
      expect(merged.getX(i)).toBeCloseTo(refPositions.getX(i), 5);
      expect(merged.getY(i)).toBeCloseTo(refPositions.getY(i), 5);
      expect(merged.getZ(i)).toBeCloseTo(refPositions.getZ(i), 5);
    }
  });

  it("gives every emissive variant its own batch", () => {
    const batches = planPropBatches([prop("lamp"), prop("stone-lantern"), prop("incense-burner"), prop("crate")]);
    expect(batches).toHaveLength(4);
    const emissive = batches.filter((batch) => batch.emissive !== undefined);
    expect(emissive.map((batch) => batch.key).sort()).toEqual([
      "emissive:#D9C9A0:0.25",
      "emissive:#E0B776:0.4",
      "emissive:#E0B776:0.5",
    ]);
    for (const batch of emissive) {
      expect(batch.vertexColors).toBe(false);
      expect(batch.color).not.toBe("#ffffff");
      expect(batch.triangles).toBeGreaterThan(0);
    }
    expect(batches.find((batch) => batch.key === PROP_OPAQUE_KEY)?.vertexColors).toBe(true);
  });

  it("is deterministic and free of NaN", () => {
    const first = planPropBatches(venueProps);
    const second = planPropBatches(venueProps);
    expect(first.map((batch) => batch.key)).toEqual(second.map((batch) => batch.key));
    expect(first.map((batch) => batch.triangles)).toEqual(second.map((batch) => batch.triangles));
    const a = first[0].geometry.getAttribute("position").array;
    const b = second[0].geometry.getAttribute("position").array;
    expect(a.length).toBe(b.length);
    for (let i = 0; i < a.length; i += 1) {
      if (a[i] !== b[i]) throw new Error(`position ${i} drifted: ${a[i]} vs ${b[i]}`);
      if (!Number.isFinite(a[i])) throw new Error(`position ${i} is not finite`);
    }
    const sphere = first[0].geometry.boundingSphere;
    expect(sphere).not.toBeNull();
    expect(Number.isFinite(sphere?.radius ?? Number.NaN)).toBe(true);
  });

  it("returns nothing for an empty street", () => {
    expect(planPropBatches([])).toEqual([]);
  });
});