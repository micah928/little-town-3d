import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { Bridge } from "../../src/world/types";
import { buildBridgeBatches, type BridgeBatches } from "../../src/render/bridges/bridge-geometry";

/**
 * Triangle counts of the two 汴京 bridges before the close-up detail pass.
 * The detail pass must stay additive: every structural batch grows, the new
 * lamp batch carries the bridgehead lantern paper, and the five batches
 * together stay inside DETAIL_BUDGET extra triangles.
 */
const BASELINE: Record<keyof BridgeBatches, number> = {
  plank: 768,
  timber: 3216,
  lamp: 0,
  arch: 396,
  stone: 96,
};
const BASELINE_TOTAL = 4476;
/**
 * 3000 covered the 虹桥 deck/railing/arch/abutment detail. The flat bridge then
 * took masonry bridgehead steps, a denser baluster parapet with a kick rail and
 * paired bridgehead lanterns, so the shared ceiling moved to 6000.
 */
const DETAIL_BUDGET = 6000;

const RAINBOW_RISE = 5.48;
const RAINBOW_RAILING = 1.05;

function makeBridge(overrides: Partial<Bridge>): Bridge {
  const span = overrides.span ?? 28;
  const center = overrides.center ?? { x: 0, z: 19 };
  return {
    id: "test",
    name: "test",
    type: "rainbow",
    span,
    deckWidth: 9,
    deckHeight: 1.4 + RAINBOW_RISE,
    archRise: RAINBOW_RISE,
    beamCount: 14,
    railingHeight: RAINBOW_RAILING,
    timberThickness: 0.42,
    start: { x: center.x, z: center.z - span / 2 },
    end: { x: center.x, z: center.z + span / 2 },
    center,
    rotation: Math.PI / 2,
    roadId: "road",
    piers: [],
    navigationClearance: RAINBOW_RISE,
    landmark: true,
    ...overrides,
  };
}

/** The two bridges the town actually renders: 虹桥 and the eastern flat bridge. */
const RAINBOW = makeBridge({ id: "rainbow", name: "虹桥", center: { x: -12, z: 19 } });
const EAST = makeBridge({
  id: "east",
  name: "东便桥",
  type: "flat",
  deckWidth: 6,
  deckHeight: 4.0,
  archRise: 2.6,
  beamCount: 0,
  railingHeight: 0.95,
  timberThickness: 0.22,
  center: { x: 26, z: 19 },
  navigationClearance: 2.6,
  landmark: false,
});
const BRIDGES: Bridge[] = [RAINBOW, EAST];

const KEYS: Array<keyof BridgeBatches> = ["plank", "timber", "lamp", "arch", "stone"];

function batchOf(batches: BridgeBatches, key: keyof BridgeBatches): THREE.BufferGeometry {
  const geometry = batches[key];
  if (!geometry) throw new Error("missing " + key + " batch");
  return geometry;
}

function positionOf(geometry: THREE.BufferGeometry): THREE.BufferAttribute {
  const attribute = geometry.getAttribute("position");
  if (!(attribute instanceof THREE.BufferAttribute)) throw new Error("missing position attribute");
  return attribute;
}

function triangles(geometry: THREE.BufferGeometry): number {
  return positionOf(geometry).count / 3;
}

function tableOf(batches: BridgeBatches): Record<string, number> {
  const table: Record<string, number> = {};
  for (const key of KEYS) table[key] = triangles(batchOf(batches, key));
  return table;
}

describe("bridge close-up detail", () => {
  it("still folds every detail into five batches", () => {
    const batches = buildBridgeBatches(BRIDGES);
    expect(Object.keys(batches)).toEqual(KEYS);
    for (const key of KEYS) {
      const geometry = batchOf(batches, key);
      expect(geometry).toBeInstanceOf(THREE.BufferGeometry);
      // Every member is a transformed unit box, so the triangle count stays a box multiple.
      expect(triangles(geometry) % 12).toBe(0);
    }
  });

  it("grows the structural batches and adds lamp paper inside the detail budget", () => {
    const batches = buildBridgeBatches(BRIDGES);
    const table = tableOf(batches);
    let total = 0;
    for (const key of KEYS) {
      if (key !== "lamp") expect(table[key]).toBeGreaterThan(BASELINE[key]);
      total += table[key];
    }
    expect(table.lamp).toBeGreaterThan(0);
    const added = total - BASELINE_TOTAL;
    expect(added).toBeGreaterThan(0);
    expect(added).toBeLessThanOrEqual(DETAIL_BUDGET);
  });

  it("is deterministic and free of NaN coordinates", () => {
    const first = buildBridgeBatches(BRIDGES);
    const second = buildBridgeBatches(BRIDGES);
    for (const key of KEYS) {
      const left = positionOf(batchOf(first, key)).array;
      const right = positionOf(batchOf(second, key)).array;
      expect(left.length).toBe(right.length);
      let mismatches = 0;
      let nonFinite = 0;
      for (let i = 0; i < left.length; i++) {
        if (left[i] !== right[i]) mismatches++;
        if (!Number.isFinite(left[i])) nonFinite++;
      }
      expect(mismatches).toBe(0);
      expect(nonFinite).toBe(0);
    }
  });

  it("keeps the caps on the railing and the stone on the ground", () => {
    const batches = buildBridgeBatches(BRIDGES);
    const timber = new THREE.Box3().setFromBufferAttribute(positionOf(batchOf(batches, "timber")));
    const stone = new THREE.Box3().setFromBufferAttribute(positionOf(batchOf(batches, "stone")));
    // Highest timber is the rainbow post cap: crown + railingHeight + 7 cm of cap
    // above the post top (the cap sinks 1 cm into the post).
    const crown = 0.55 + RAINBOW_RISE;
    expect(timber.max.y).toBeCloseTo(crown + RAINBOW_RAILING + 0.07, 2);
    // The abutment block bottoms out at -0.9, and nothing stone-built towers
    // above the wing walls / lantern plinths at the bridgehead.
    expect(stone.min.y).toBeCloseTo(-0.9, 2);
    expect(stone.max.y).toBeGreaterThan(0.8);
    expect(stone.max.y).toBeLessThan(1.0);
  });

  it("gives the flat bridge its own masonry form instead of the woven arch", () => {
    const rainbow = buildBridgeBatches([RAINBOW]);
    const flat = buildBridgeBatches([EAST]);
    // 编木拱 exists only on 虹桥: the flat deck carries no arch batch at all.
    expect(triangles(batchOf(rainbow, "arch"))).toBeGreaterThan(0);
    expect(flat.arch).toBeNull();
    // 东便桥 spends the difference on masonry: three steps plus a lantern plinth
    // at each end, which 虹桥 does not have.
    expect(triangles(batchOf(flat, "stone"))).toBeGreaterThan(
      triangles(batchOf(rainbow, "stone"))
    );
  });
});
