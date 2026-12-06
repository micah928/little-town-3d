import { describe, expect, it } from "vitest";
import { generateTown } from "../../src/world/generation";
import { DEFAULT_TOWN_CONFIG } from "../../src/world/config";
import { validateWorld } from "../../src/world/validation";
import { riverCenterAtX } from "../../src/world/river/river-geometry";

const CONFIG = { ...DEFAULT_TOWN_CONFIG, stylePreset: "northern-song-bianjing" as const, seed: "little-town-001" };
const world = generateTown({ config: CONFIG });

function walk(value: unknown, path: string, bad: string[]): void {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) bad.push(path);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((v, i) => walk(v, `${path}[${i}]`, bad));
    return;
  }
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) walk(v, `${path}.${k}`, bad);
  }
}

describe("北宋汴京整体世界", () => {
  it("生成器打上了北宋风格标记并产出历史层", () => {
    expect(world.stylePreset).toBe("northern-song-bianjing");
    expect(world.river).toBeDefined();
    expect(world.bridges?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(world.docks?.length ?? 0).toBeGreaterThan(0);
    expect(world.shops?.length ?? 0).toBeGreaterThan(0);
  });

  it("世界可以无损序列化并还原", () => {
    const json = JSON.stringify(world);
    const round = JSON.parse(json);
    expect(round.stylePreset).toBe(world.stylePreset);
    expect(round.buildings).toHaveLength(world.buildings.length);
    expect(JSON.stringify(round)).toBe(json);
  });

  it("整个世界没有任何 NaN 或 Infinity", () => {
    const bad: string[] = [];
    walk(world, "world", bad);
    expect(bad.slice(0, 5)).toEqual([]);
  });

  it("同种子两次生成完全一致，换种子结果不同", () => {
    const again = generateTown({ config: CONFIG });
    expect(JSON.stringify(again)).toBe(JSON.stringify(world));
    const other = generateTown({ config: { ...CONFIG, seed: "bianjing-002" } });
    expect(JSON.stringify(other)).not.toBe(JSON.stringify(world));
  });

  it("跨图层引用闭合：建筑↔地块↔街区↔商铺↔码头", () => {
    const blocks = new Map(world.blocks.map((b) => [b.id, b]));
    const parcels = new Map(world.parcels.map((p) => [p.id, p]));
    const edges = new Set(world.roads.edges.map((e) => e.id));
    const docks = new Map((world.docks ?? []).map((d) => [d.id, d]));

    for (const building of world.buildings) {
      const parcel = parcels.get(building.parcelId);
      expect(parcel, building.id).toBeDefined();
      expect(blocks.has(building.blockId), building.id).toBe(true);
      expect(parcel!.blockId).toBe(building.blockId);
    }
    for (const parcel of world.parcels) {
      expect(blocks.has(parcel.blockId), parcel.id).toBe(true);
      if (parcel.frontageRoadId) expect(edges.has(parcel.frontageRoadId), parcel.id).toBe(true);
    }
    for (const shop of world.shops ?? []) {
      expect(edges.has(shop.roadId), shop.id).toBe(true);
      expect(world.buildings.some((b) => b.id === shop.buildingId), shop.id).toBe(true);
    }
    for (const dock of world.docks ?? []) {
      if (dock.accessRoadId) expect(edges.has(dock.accessRoadId), dock.id).toBe(true);
      for (const id of dock.buildingIds) expect(world.buildings.some((b) => b.id === id), id).toBe(true);
    }
    for (const id of world.river!.docks) expect(docks.has(id), id).toBe(true);
    for (const id of world.river!.bridges) {
      expect(world.bridges!.some((b) => b.id === id), id).toBe(true);
    }
  });

  it("桥与河道的关系正确：都在河上、且与河正交", () => {
    const river = world.river!;
    for (const bridge of world.bridges ?? []) {
      const axis = riverCenterAtX(river, bridge.center.x);
      expect(Number.isFinite(bridge.center.z), bridge.id).toBe(true);
      expect(Math.abs(bridge.center.z - axis.z), bridge.id).toBeLessThanOrEqual(river.width / 4);
      expect(Math.abs(Math.cos(bridge.rotation)), bridge.id).toBeLessThan(0.01);
      expect(bridge.roadId.length).toBeGreaterThan(0);
    }
  });

  it("通用世界校验没有报错", () => {
    const result = validateWorld(world);
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
  });

  it("现代风格不受影响：默认配置仍生成现代小镇且无河道", () => {
    const modern = generateTown({ config: { ...DEFAULT_TOWN_CONFIG, seed: "little-town-001" } });
    expect(modern.stylePreset).toBeUndefined();
    expect(modern.river).toBeUndefined();
    expect(modern.bridges).toBeUndefined();
    expect(modern.shops).toBeUndefined();
    expect(modern.buildings.length).toBeGreaterThan(0);
    expect(modern.props.length).toBeGreaterThan(0);
    expect(validateWorld(modern).valid).toBe(true);
  });
});
