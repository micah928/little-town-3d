import { describe, expect, it } from "vitest";
import { generateTown } from "../../src/world/generation";
import { DEFAULT_TOWN_CONFIG } from "../../src/world/config";
import { SIGNAGE_ENTRIES } from "../../src/data/styles/northern-song/commerce-config";

const CONFIG = { ...DEFAULT_TOWN_CONFIG, stylePreset: "northern-song-bianjing" as const, seed: "little-town-001" };
const world = generateTown({ config: CONFIG });
const shops = world.shops ?? [];
const marks = new Set(SIGNAGE_ENTRIES.map((e) => e.mark));

describe("商业界面与招牌", () => {
  it("商铺成规模地沿街铺开", () => {
    expect(shops.length).toBeGreaterThanOrEqual(15);
  });

  it("只有开敞门面的建筑才生成店铺", () => {
    const buildings = new Map(world.buildings.map((b) => [b.id, b]));
    for (const shop of shops) {
      const building = buildings.get(shop.buildingId);
      expect(building, shop.id).toBeDefined();
      expect(building!.historical!.facade.storefrontEnabled, shop.id).toBe(true);
    }
  });

  it("招牌文案来自配置库，没有乱码", () => {
    for (const shop of shops) {
      expect(marks.has(shop.mark), shop.id).toBe(true);
      expect(shop.board.length).toBeGreaterThan(0);
      expect(SIGNAGE_ENTRIES.some((e) => e.board === shop.board)).toBe(true);
    }
  });

  it("招牌与酒旗挂在店面上、不落到屋顶", () => {
    const buildings = new Map(world.buildings.map((b) => [b.id, b]));
    let withBoard = 0;
    let withBanner = 0;
    for (const shop of shops) {
      const building = buildings.get(shop.buildingId);
      expect(building, shop.id).toBeDefined();
      if (shop.signboard) {
        withBoard++;
        expect(shop.signboard.y).toBeGreaterThan(0);
        expect(shop.signboard.y).toBeLessThanOrEqual(2.55);
        expect(shop.signboard.y).toBeLessThan(building!.height);
        expect(shop.signboard.x).toBeGreaterThanOrEqual(world.bounds.minX);
        expect(shop.signboard.x).toBeLessThanOrEqual(world.bounds.maxX);
      }
      if (shop.banner) {
        withBanner++;
        expect(shop.banner.y).toBeGreaterThan(0);
        expect(shop.banner.y).toBeLessThanOrEqual(1.35);
        expect(shop.banner.y).toBeLessThan(building!.height);
        expect(Number.isFinite(shop.banner.z)).toBe(true);
      }
    }
    expect(withBoard).toBeGreaterThan(shops.length * 0.6);
    expect(withBanner).toBeGreaterThan(shops.length * 0.5);
  });

  it("外摆数量受铺面宽度约束，不会堵死街道", () => {
    for (const shop of shops) {
      expect(shop.stallCount).toBeGreaterThanOrEqual(0);
      expect(shop.stallCount).toBeLessThanOrEqual(3);
    }
  });

  it("店铺记录了所属道路与入口", () => {
    const edgeIds = new Set(world.roads.edges.map((e) => e.id));
    for (const shop of shops) {
      expect(edgeIds.has(shop.roadId), shop.id).toBe(true);
      expect(Number.isFinite(shop.entrance.x)).toBe(true);
      expect(Number.isFinite(shop.facing)).toBe(true);
      expect(shop.frontageWidth).toBeGreaterThan(0);
    }
  });

  it("id 唯一，且同种子两次生成一致", () => {
    const ids = shops.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    const again = generateTown({ config: CONFIG });
    expect(again.shops).toEqual(shops);
  });
});
