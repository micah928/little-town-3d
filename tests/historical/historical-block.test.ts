import { describe, expect, it } from "vitest";
import { generateTown } from "../../src/world/generation";
import { DEFAULT_TOWN_CONFIG } from "../../src/world/config";
import { riverDistance, riverHalfCorridor } from "../../src/world/river/river-geometry";
import type { ZoneType } from "../../src/world/types";

const CONFIG = { ...DEFAULT_TOWN_CONFIG, stylePreset: "northern-song-bianjing" as const, seed: "little-town-001" };
const world = generateTown({ config: CONFIG });
const river = world.river!;
const ZONES: ZoneType[] = ["residential", "commercial", "office", "civic", "park", "mixed"];

function rectOf(polygon: Array<{ x: number; z: number }>) {
  const xs = polygon.map((p) => p.x);
  const zs = polygon.map((p) => p.z);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
}

describe("历史街区", () => {
  it("街区数量足以构成一座市镇", () => {
    expect(world.blocks.length).toBeGreaterThanOrEqual(20);
    expect(world.blocks.length).toBeLessThanOrEqual(80);
  });

  it("每个街区都是有效多边形", () => {
    for (const block of world.blocks) {
      expect(block.polygon.length).toBeGreaterThanOrEqual(3);
      expect(block.area).toBeGreaterThan(0);
      expect(Number.isFinite(block.center.x)).toBe(true);
      expect(Number.isFinite(block.center.z)).toBe(true);
    }
    const ids = world.blocks.map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("街区避开了河道走廊", () => {
    const clearance = riverHalfCorridor(river);
    for (const block of world.blocks) {
      const probes = [...block.polygon, block.center];
      for (const p of probes) {
        expect(riverDistance(river, p), block.id).toBeGreaterThan(clearance - 0.5);
      }
    }
  });

  it("功能区取值合法且商业区占主导", () => {
    for (const block of world.blocks) expect(ZONES).toContain(block.zone);
    const commercial = world.blocks.filter((b) => b.zone === "commercial").length;
    expect(commercial).toBeGreaterThan(0);
    expect(commercial).toBeGreaterThan(world.blocks.filter((b) => b.zone === "residential").length * 0.5);
  });

  it("街区记录了临街道路且道路存在", () => {
    const edgeIds = new Set(world.roads.edges.map((e) => e.id));
    for (const block of world.blocks) {
      expect(block.frontageRoadIds?.length ?? 0, block.id).toBeGreaterThan(0);
      for (const id of block.frontageRoadIds ?? []) expect(edgeIds.has(id), id).toBe(true);
    }
  });

  it("地块全部落在所属街区范围内", () => {
    const byId = new Map(world.blocks.map((b) => [b.id, b]));
    for (const parcel of world.parcels) {
      const block = byId.get(parcel.blockId);
      expect(block, parcel.id).toBeDefined();
      const outer = rectOf(block!.polygon);
      for (const p of parcel.polygon) {
        expect(p.x).toBeGreaterThanOrEqual(outer.minX - 0.01);
        expect(p.x).toBeLessThanOrEqual(outer.maxX + 0.01);
        expect(p.z).toBeGreaterThanOrEqual(outer.minZ - 0.01);
        expect(p.z).toBeLessThanOrEqual(outer.maxZ + 0.01);
      }
    }
  });

  it("块与地块的引用双向一致", () => {
    const parcelIds = new Set(world.parcels.map((p) => p.id));
    for (const block of world.blocks) {
      for (const id of block.parcelIds) expect(parcelIds.has(id), id).toBe(true);
    }
    for (const parcel of world.parcels) {
      const block = world.blocks.find((b) => b.id === parcel.blockId)!;
      expect(block.parcelIds).toContain(parcel.id);
    }
  });

  it("同种子两次生成的街区完全一致", () => {
    const again = generateTown({ config: CONFIG });
    expect(again.blocks).toEqual(world.blocks);
    expect(again.parcels).toEqual(world.parcels);
  });
});
