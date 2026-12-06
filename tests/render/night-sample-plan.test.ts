import { describe, expect, it } from "vitest";
import { DEFAULT_TOWN_CONFIG } from "../../src/world/config";
import { generateTown } from "../../src/world/generation";
import { findNightBuildings, isNightMinute, planNightSample, roofOutlineSegments } from "../../src/render/night/night-sample-plan";

const world = generateTown({
  config: { ...DEFAULT_TOWN_CONFIG, stylePreset: "northern-song-bianjing" as const, seed: "4242" },
});

describe("V1.2.8.3 河岸整体夜景计划", () => {
  it("从已有 Building 数据生成九条屋顶轮廓，作为调试基准", () => {
    const building = world.buildings.find((entry) => entry.historical?.roof);
    expect(building).toBeDefined();
    const segments = roofOutlineSegments(building!);
    expect(segments).toHaveLength(9 * 6);
    for (const value of segments) expect(Number.isFinite(value)).toBe(true);
    const ys = segments.filter((_, index) => index % 3 === 1);
    expect(Math.max(...ys)).toBeGreaterThan(building!.height);
  });

  it("17:00 开灯、06:00 关灯，白天不亮", () => {
    expect(isNightMinute(16 * 60 + 59)).toBe(false);
    expect(isNightMinute(17 * 60)).toBe(true);
    expect(isNightMinute(5 * 60 + 59)).toBe(true);
    expect(isNightMinute(6 * 60)).toBe(false);
  });

  it("沿河建筑使用真实屋顶/墙面/窗面，佛塔逐层，三桥全部纳入", () => {
    const plan = planNightSample(world);
    expect(plan.buildings.length).toBeGreaterThan(0);
    expect(plan.buildings).toContain("bldg-0012");
    expect(plan.buildings).toContain("bldg-0014");
    expect(plan.surfaces.positions.length).toBeGreaterThan(plan.buildings.length * 9 * 3);
    expect(plan.surfaces.positions.length).toBe(plan.surfaces.colors.length);
    expect(plan.windows.positions.length).toBeGreaterThan(0);
    expect(plan.pagoda.positions.length).toBeGreaterThan(0);
    expect(plan.pagodaAnchor?.tiers).toBe(7);
    expect(plan.bridgeIds).toEqual(expect.arrayContaining(["bridge-west", "bridge-rainbow", "bridge-east"]));
    expect(plan.spots.length).toBeLessThanOrEqual(6);
  });

  it("只选沿河普通建筑或近河的院落，不把全城搬进夜景批", () => {
    const selected = findNightBuildings(world);
    expect(selected.length).toBeLessThan(world.buildings.length);
    for (const building of selected) {
      const data = building.historical;
      expect(data).toBeDefined();
      expect(Boolean(data?.riverfront) || Boolean(data?.compound)).toBe(true);
    }
  });
});