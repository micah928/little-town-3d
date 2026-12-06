import { describe, expect, it } from "vitest";
import { DEFAULT_TOWN_CONFIG } from "../../src/world/config";
import { BIANJING_RIVER } from "../../src/data/styles/northern-song/river-config";
import { generateRiver } from "../../src/world/river/river-generator";
import { validateRiver } from "../../src/world/river/river-validation";
import {
  riverCenterAtX,
  riverCorridorPolygon,
  riverHalfCorridor,
} from "../../src/world/river/river-geometry";

const CONFIG = { ...DEFAULT_TOWN_CONFIG, stylePreset: "northern-song-bianjing" as const };
const bounds = { minX: -CONFIG.width / 2, maxX: CONFIG.width / 2, minZ: -CONFIG.depth / 2, maxZ: CONFIG.depth / 2 };

describe("汴河河道生成", () => {
  const river = generateRiver(CONFIG, BIANJING_RIVER);

  it("中心线按配置采样并横贯全城", () => {
    expect(river.centerline).toHaveLength(BIANJING_RIVER.samples);
    expect(river.centerline[0].x).toBeCloseTo(-CONFIG.width / 2, 3);
    expect(river.centerline[river.centerline.length - 1].x).toBeCloseTo(CONFIG.width / 2, 3);
    for (let i = 1; i < river.centerline.length; i++) {
      expect(river.centerline[i].x).toBeGreaterThan(river.centerline[i - 1].x);
    }
  });

  it("河道完全位于城市边界内", () => {
    const check = validateRiver(river, bounds);
    expect(check.errors).toEqual([]);
    expect(check.valid).toBe(true);
    const half = riverHalfCorridor(river);
    for (const p of river.centerline) {
      expect(p.z - half).toBeGreaterThan(bounds.minZ);
      expect(p.z + half).toBeLessThan(bounds.maxZ);
    }
  });

  it("曲线连续，没有折线感", () => {
    let maxTurn = 0;
    for (let i = 1; i < river.centerline.length - 1; i++) {
      const a = river.centerline[i - 1];
      const b = river.centerline[i];
      const c = river.centerline[i + 1];
      const h1 = Math.atan2(b.z - a.z, b.x - a.x);
      const h2 = Math.atan2(c.z - b.z, c.x - b.x);
      let d = Math.abs(h2 - h1);
      if (d > Math.PI) d = Math.PI * 2 - d;
      maxTurn = Math.max(maxTurn, d);
    }
    expect(maxTurn).toBeLessThan(Math.PI / 8);
  });

  it("水面宽度等于配置，且与种子无关", () => {
    expect(river.width).toBe(BIANJING_RIVER.width);
    expect(river.depth).toBe(BIANJING_RIVER.depth);
    const other = generateRiver({ ...CONFIG, seed: "bianjing-002" }, BIANJING_RIVER);
    expect(other.centerline).toEqual(river.centerline);
  });

  it("同配置两次生成完全一致", () => {
    expect(generateRiver(CONFIG, BIANJING_RIVER)).toEqual(river);
  });

  it("河道走廊多边形闭合且点数等于中心线两倍", () => {
    const poly = riverCorridorPolygon(river);
    expect(poly).toHaveLength(river.centerline.length * 2);
    for (const p of poly) {
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.z)).toBe(true);
    }
  });

  it("按 x 插值取到的中心点落在相邻采样之间", () => {
    const mid = riverCenterAtX(river, 0);
    const half = riverHalfCorridor(river);
    expect(mid.x).toBe(0);
    expect(Math.abs(mid.z - BIANJING_RIVER.centerZ)).toBeLessThanOrEqual(BIANJING_RIVER.meanderAmplitude);
    expect(river.width / 2).toBeLessThan(half);
  });
});
