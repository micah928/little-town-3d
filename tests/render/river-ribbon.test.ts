import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { DEFAULT_TOWN_CONFIG } from "../../src/world/config";
import { BIANJING_RIVER } from "../../src/data/styles/northern-song/river-config";
import { generateRiver } from "../../src/world/river/river-generator";
import { riverDistance } from "../../src/world/river/river-geometry";
import { buildRiverRibbon } from "../../src/render/town/river-ribbon";

const CONFIG = { ...DEFAULT_TOWN_CONFIG, stylePreset: "northern-song-bianjing" as const };
const river = generateRiver(CONFIG, BIANJING_RIVER);

function position(geometry: THREE.BufferGeometry): THREE.BufferAttribute {
  const attribute = geometry.getAttribute("position");
  if (!(attribute instanceof THREE.BufferAttribute)) throw new Error("missing position");
  return attribute;
}

describe("river ribbon", () => {
  it("builds water, silt, bank, quay and coping as finite geometry", () => {
    const ribbon = buildRiverRibbon(river);
    for (const [name, geometry] of Object.entries(ribbon)) {
      expect(geometry, name).not.toBeNull();
      const values = position(geometry as THREE.BufferGeometry).array;
      expect(values.length, name).toBeGreaterThan(0);
      for (const value of values) expect(Number.isFinite(value), name).toBe(true);
    }
  });

  it("keeps the water sheet below the bank and the silt between them", () => {
    const ribbon = buildRiverRibbon(river);
    const water = position(ribbon.water!);
    const bank = position(ribbon.bank!);
    const sand = position(ribbon.sand!);
    for (let i = 0; i < water.count; i++) expect(water.getY(i)).toBeCloseTo(-0.24, 5);
    for (let i = 0; i < bank.count; i++) expect(bank.getY(i)).toBeCloseTo(0.13, 5);
    let minSand = Infinity;
    let maxSand = -Infinity;
    for (let i = 0; i < sand.count; i++) {
      minSand = Math.min(minSand, sand.getY(i));
      maxSand = Math.max(maxSand, sand.getY(i));
    }
    expect(minSand).toBeGreaterThanOrEqual(-0.37);
    expect(maxSand).toBeLessThanOrEqual(0.17);
  });

  it("varies the silt width along the bank and tints it with vertex colours", () => {
    const ribbon = buildRiverRibbon(river);
    const sand = position(ribbon.sand!);
    const sandColor = ribbon.sand!.getAttribute("color");
    expect(sandColor.count).toBe(sand.count);
    const inner: number[] = [];
    for (let i = 0; i < sand.count; i++) {
      if (sand.getY(i) < -0.3) {
        inner.push(riverDistance(river, { x: sand.getX(i), z: sand.getZ(i) }));
      }
    }
    expect(inner.length).toBeGreaterThan(20);
    expect(Math.max(...inner) - Math.min(...inner)).toBeGreaterThan(0.4);

    const bankColor = ribbon.bank!.getAttribute("color");
    expect(bankColor.count).toBe(position(ribbon.bank!).count);
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < bankColor.count; i++) {
      min = Math.min(min, bankColor.getX(i));
      max = Math.max(max, bankColor.getX(i));
    }
    expect(max - min).toBeGreaterThan(0.05);
  });
});
