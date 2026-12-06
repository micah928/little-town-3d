import { describe, expect, it } from "vitest";
import { cityConfig } from "../../src/world/city-scale";
import { generateTown } from "../../src/world/generation";
import type { TownProp } from "../../src/world/types";
import { venueDressingFor } from "../../src/world/venues/venue-plan-cache";
import { planPropBatches } from "../../src/render/historical-props/prop-batch";
import { propParts } from "../../src/render/historical-props/prop-parts";
import {
  advanceWindPhase,
  PROP_WIND_ATTRIBUTE,
  PROP_WIND_PART_WEIGHTS,
  PROP_WIND_VERTEX_CHUNK,
  PROP_WIND_VERTEX_HEAD,
  propPartWeight,
  propWindOffset,
  propWindSeed,
  propWindWeight,
  WIND_SWAY_METRES,
  windAmplitude,
  windFactor,
  windPhaseRate,
} from "../../src/render/historical-props/prop-wind";

const world = generateTown({ config: cityConfig("stage7", { seed: "4242" }) });
const venueProps = venueDressingFor(world).props;

function prop(kind: TownProp["kind"], overrides: Partial<TownProp> = {}): TownProp {
  return { id: `test-${kind}`, kind, position: { x: 0, y: 0, z: 0 }, rotation: 0, scale: 1, ...overrides };
}

function vertexCountOf(kind: TownProp["kind"], partIndex: number): number {
  const index = propParts(kind)[partIndex].geometry.getIndex();
  return index ? index.count : propParts(kind)[partIndex].geometry.getAttribute("position").count;
}

function windOf(kind: TownProp["kind"], overrides: Partial<TownProp> = {}) {
  const [batch] = planPropBatches([prop(kind, overrides)]);
  const attribute = batch.geometry.getAttribute(PROP_WIND_ATTRIBUTE);
  expect(attribute.itemSize).toBe(2);
  expect(attribute.count).toBe(batch.geometry.getAttribute("position").count);
  return attribute;
}

describe("prop wind", () => {
  it("gives every batch a wind attribute, empty props included", () => {
    expect(planPropBatches([])).toEqual([]);
    for (const batch of planPropBatches(venueProps)) {
      const attribute = batch.geometry.getAttribute(PROP_WIND_ATTRIBUTE);
      expect(attribute.itemSize).toBe(2);
      expect(attribute.count).toBe(batch.geometry.getAttribute("position").count);
    }
  });

  it("marks tree crowns 1.0, trunks under 0.25 and everything else 0", () => {
    const tree = windOf("tree");
    let canopy = 0;
    for (let i = 0; i < tree.count; i += 1) canopy = Math.max(canopy, tree.getX(i));
    expect(canopy).toBeCloseTo(1, 6);

    const trunkVertices = vertexCountOf("tree", 0);
    let trunk = 0;
    for (let i = 0; i < trunkVertices; i += 1) trunk = Math.max(trunk, tree.getX(i));
    expect(trunk).toBeGreaterThan(0.03);
    expect(trunk).toBeLessThanOrEqual(0.25);
    let planted = 1;
    for (let i = 0; i < trunkVertices; i += 1) planted = Math.min(planted, tree.getX(i));
    expect(planted).toBe(0);

    for (const kind of ["lamp", "bench", "crate", "rockery", "river-rock", "boat"] as const) {
      const other = windOf(kind);
      for (let i = 0; i < other.count; i += 1) expect(other.getX(i)).toBe(0);
    }
  });

  it("seeds the phase from the prop position, not the vertex", () => {
    const tree = windOf("tree", { position: { x: 12.5, y: 0, z: -30.25 } });
    const seed = propWindSeed(12.5, -30.25);
    for (let i = 0; i < tree.count; i += 1) expect(tree.getY(i)).toBeCloseTo(seed, 4);
    expect(seed).toBeGreaterThanOrEqual(0);
    expect(seed).toBeLessThan(Math.PI * 2);
    const neighbour = propWindSeed(12.5 + 5, -30.25);
    expect(Math.abs(neighbour - seed)).toBeGreaterThan(0.5);
  });

  it("is reproducible and free of NaN", () => {
    const a = planPropBatches(venueProps)[0].geometry.getAttribute(PROP_WIND_ATTRIBUTE);
    const b = planPropBatches(venueProps)[0].geometry.getAttribute(PROP_WIND_ATTRIBUTE);
    expect(a.count).toBe(b.count);
    for (let i = 0; i < a.count; i += 1) {
      expect(a.getX(i)).toBe(b.getX(i));
      expect(a.getY(i)).toBe(b.getY(i));
      expect(Number.isFinite(a.getX(i))).toBe(true);
      expect(Number.isFinite(a.getY(i))).toBe(true);
    }
  });

  it("keeps the heaviest crown inside 0.12 x its own radius at full wind", () => {
    const willowRadius = 1.15;
    expect(WIND_SWAY_METRES).toBeLessThanOrEqual(0.12 * willowRadius + 1e-9);
    for (let i = 0; i < 240; i += 1) {
      const phase = i * 0.137;
      const offset = propWindOffset(propWindSeed(3, 4), phase, 1, windAmplitude(1));
      expect(Math.hypot(offset.x, offset.z)).toBeLessThanOrEqual(WIND_SWAY_METRES + 1e-9);
    }
    for (const [kind, weights] of Object.entries(PROP_WIND_PART_WEIGHTS)) {
      for (const weight of weights ?? []) expect(weight).toBeGreaterThanOrEqual(0);
      for (const weight of weights ?? []) expect(weight).toBeLessThanOrEqual(1);
      expect(propPartWeight(kind as TownProp["kind"], 99)).toBe(0);
    }
  });

  it("tapers the sway to the ground and shares one falloff per kind", () => {
    expect(propWindWeight(1, 0, 4)).toBe(0);
    expect(propWindWeight(1, 4, 4)).toBe(1);
    expect(propWindWeight(1, 9, 4)).toBe(1);
    expect(propWindWeight(1, 2, 4)).toBeCloseTo(0.25, 9);
    expect(propWindWeight(0, 2, 4)).toBe(0);
    expect(propWindWeight(1, 2, 0)).toBe(0);
  });

  it("blows gently under a clear sky and near the cap in heavy rain", () => {
    expect(windFactor(0.4)).toBeCloseTo(0.0486, 3);
    expect(windFactor(0.4) * WIND_SWAY_METRES).toBeCloseTo(0.0067, 3);
    expect(windFactor(2.4)).toBeGreaterThan(0.85);
    expect(windFactor(0.9)).toBeGreaterThan(windFactor(0.4));
    expect(windFactor(0.9)).toBeLessThan(windFactor(2.4));
    expect(windFactor(99)).toBe(1);
    expect(windFactor(-5)).toBe(0);
    expect(windFactor(Number.NaN)).toBe(0);
    expect(windPhaseRate(1)).toBeGreaterThan(windPhaseRate(0));
    expect(advanceWindPhase(1, 0.5, 0)).toBeCloseTo(1 + windPhaseRate(0) * 0.5, 9);
    expect(advanceWindPhase(1, -1, 0)).toBe(1);
  });

  it("injects a world-space sway after begin_vertex", () => {
    expect(PROP_WIND_VERTEX_CHUNK.startsWith("#include <begin_vertex>")).toBe(true);
    expect(PROP_WIND_VERTEX_CHUNK).toContain(`${PROP_WIND_ATTRIBUTE}.x`);
    expect(PROP_WIND_VERTEX_CHUNK).toContain(`${PROP_WIND_ATTRIBUTE}.y`);
    expect(PROP_WIND_VERTEX_CHUNK).toContain("uWindAmplitude");
    expect(PROP_WIND_VERTEX_CHUNK).not.toContain("modelViewMatrix");
  });

  // A shader attribute that no buffer feeds reads as zero and drops the sway
  // without a warning, so both ends of the name are pinned to one constant.
  it("binds the shader attribute to the name the batch geometry writes", () => {
    expect(PROP_WIND_VERTEX_HEAD).toContain(`attribute vec2 ${PROP_WIND_ATTRIBUTE};`);
    const [batch] = planPropBatches([prop("tree")]);
    expect(batch.geometry.getAttribute(PROP_WIND_ATTRIBUTE)).toBeTruthy();
  });
});
