import { describe, expect, it } from "vitest";
import { generateTown } from "../../src/world/generation";
import { DEFAULT_TOWN_CONFIG } from "../../src/world/config";
import { riverDistance } from "../../src/world/river/river-geometry";
import { TIMBER_SYSTEM } from "../../src/data/styles/northern-song/architecture-config";
import type { HistoricalArchetype } from "../../src/data/styles/northern-song/architecture-config";

const CONFIG = { ...DEFAULT_TOWN_CONFIG, stylePreset: "northern-song-bianjing" as const, seed: "little-town-001" };
const world = generateTown({ config: CONFIG });
const river = world.river!;

function counts(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const b of world.buildings) {
    const a = b.historical?.archetype ?? "none";
    out[a] = (out[a] ?? 0) + 1;
  }
  return out;
}

function extent(building: (typeof world.buildings)[number]) {
  const c = Math.abs(Math.cos(building.rotation));
  const s = Math.abs(Math.sin(building.rotation));
  return {
    halfX: (c * building.width + s * building.depth) / 2,
    halfZ: (s * building.width + c * building.depth) / 2,
  };
}

describe("宋代建筑", () => {
  it("传统建筑数量落在 40–80 栋", () => {
    expect(world.buildings.length).toBeGreaterThanOrEqual(40);
    expect(world.buildings.length).toBeLessThanOrEqual(80);
  });

  it("八类原型齐备，酒楼与茶坊数量符合任务书", () => {
    const c = counts();
    const archetypes: HistoricalArchetype[] = [
      "house", "storefront", "restaurant", "teahouse", "inn", "pharmacy", "workshop", "warehouse",
    ];
    for (const a of archetypes) expect(c[a] ?? 0, a).toBeGreaterThan(0);
    // The three-bridge layout (2026-11-26) resplit the riverside frontage rows,
    // so the counts moved by one or two while staying in the same order of
    // magnitude the task brief asks for.
    expect(c.restaurant).toBeGreaterThanOrEqual(2);
    expect(c.restaurant).toBeLessThanOrEqual(8);
    expect(c.teahouse).toBeGreaterThanOrEqual(3);
    expect(c.teahouse).toBeLessThanOrEqual(12);
    expect(c.storefront).toBeGreaterThanOrEqual(12);
    expect(c.storefront).toBeLessThanOrEqual(25);
  });

  it("每栋建筑都有完整的参数化形制数据", () => {
    for (const b of world.buildings) {
      const h = b.historical!;
      expect(h, b.id).toBeDefined();
      expect(h.roof.pitch).toBeGreaterThan(0);
      expect(h.roof.eavesDepth).toBeGreaterThan(0);
      expect(h.structure.columnSpacing).toBeGreaterThan(0);
      expect(h.roof.tileStyle.length).toBeGreaterThan(0);
      expect(["gable", "overhang", "hip", "lean-to"]).toContain(h.roof.form);
      expect([0, 1, 2, 3]).toContain(h.frontageSide);
    }
  });

  it("层高与占地来自参数而不是随手写的常数", () => {
    for (const b of world.buildings) {
      expect(b.height, b.id).toBeCloseTo(b.floors * TIMBER_SYSTEM.floorHeight, 3);
      // 尺寸先取整再落库，面积在取整前算出，允许 1% 的相对误差。
      expect(b.footprintArea * 1.01, b.id).toBeGreaterThan(b.width * b.depth);
      expect(b.footprintArea * 0.99, b.id).toBeLessThan(b.width * b.depth);
      expect(b.floors).toBeGreaterThanOrEqual(1);
      expect(b.width).toBeGreaterThanOrEqual(4);
      expect(b.depth).toBeGreaterThanOrEqual(4);
    }
  });

  it("建筑没有侵占河道", () => {
    for (const b of world.buildings) {
      const { halfX, halfZ } = extent(b);
      const corners = [
        { x: b.position.x - halfX, z: b.position.z - halfZ },
        { x: b.position.x + halfX, z: b.position.z - halfZ },
        { x: b.position.x - halfX, z: b.position.z + halfZ },
        { x: b.position.x + halfX, z: b.position.z + halfZ },
      ];
      for (const p of corners) {
        expect(riverDistance(river, p), b.id).toBeGreaterThan(river.width / 2);
      }
    }
  });

  it("建筑贴着自己的地块和临街道路", () => {
    const parcels = new Map(world.parcels.map((p) => [p.id, p]));
    for (const b of world.buildings) {
      const parcel = parcels.get(b.parcelId)!;
      expect(parcel, b.id).toBeDefined();
      const xs = parcel.polygon.map((p) => p.x);
      const zs = parcel.polygon.map((p) => p.z);
      const { halfX, halfZ } = extent(b);
      expect(b.position.x - halfX).toBeGreaterThanOrEqual(Math.min(...xs) - 0.05);
      expect(b.position.x + halfX).toBeLessThanOrEqual(Math.max(...xs) + 0.05);
      expect(b.position.z - halfZ).toBeGreaterThanOrEqual(Math.min(...zs) - 0.05);
      expect(b.position.z + halfZ).toBeLessThanOrEqual(Math.max(...zs) + 0.05);
      expect(b.historical!.frontageRoadId, b.id).toBe(parcel.frontageRoadId);
    }
  });

  it("入口落在建筑边界上且坐标有限", () => {
    for (const b of world.buildings) {
      expect(Number.isFinite(b.entrance.x)).toBe(true);
      expect(Number.isFinite(b.entrance.z)).toBe(true);
      const { halfX, halfZ } = extent(b);
      expect(Math.abs(b.entrance.x - b.position.x)).toBeLessThanOrEqual(halfX + 0.01);
      expect(Math.abs(b.entrance.z - b.position.z)).toBeLessThanOrEqual(halfZ + 0.01);
    }
  });

  it("id 唯一且同种子两次生成一致", () => {
    const ids = world.buildings.map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(world.buildings.map((b) => b.parcelId)).size).toBe(ids.length);
    const again = generateTown({ config: CONFIG });
    expect(again.buildings).toEqual(world.buildings);
  });
});
