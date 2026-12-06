import { describe, expect, it } from "vitest";
import { generateHouseholds, deriveHousingCapacity } from "../../../src/simulation/households";
import { initializeTownSimulation } from "../../../src/simulation/initialize-town-simulation";
import { CHILD_MAX_AGE, ELDER_MIN_AGE } from "../../../src/simulation/residents";
import { DEFAULT_TOWN_CONFIG } from "../../../src/world/config";
import { generateTown } from "../../../src/world/generation";

const CONFIG = {
  ...DEFAULT_TOWN_CONFIG,
  stylePreset: "northern-song-bianjing" as const,
  seed: "little-town-001",
};
const town = generateTown({ config: CONFIG });
const sim = initializeTownSimulation(town, { targetResidents: 100 });
const world = sim.world;

describe("居民身份与引用完整性", () => {
  it("居民 ID 唯一且格式统一", () => {
    const ids = world.residents.map((r) => r.id);
    expect(ids.length, "人口不应为空").toBeGreaterThan(0);
    expect(new Set(ids).size, "居民 ID 必须唯一").toBe(ids.length);
    for (const id of ids) {
      expect(/^res-\d{4}$/.test(id), `ID ${id} 应符合 res-0000 格式`).toBe(true);
    }
  });

  it("姓名非空，且户名取自家主姓氏", () => {
    const byId = new Map(world.residents.map((r) => [r.id, r] as const));
    for (const resident of world.residents) {
      expect(resident.name.length, `居民 ${resident.id} 必须有姓名`).toBeGreaterThanOrEqual(2);
    }
    for (const household of world.households) {
      const head = household.members.find((m) => m.relationToHead === "head");
      expect(head, `家庭 ${household.id} 必须有家主`).toBeDefined();
      const headResident = byId.get(head!.residentId);
      expect(headResident, "家主必须是真实居民").toBeDefined();
      expect(household.name, "户名应是家主姓氏加「家」").toBe(`${headResident!.name.slice(0, 1)}家`);
    }
  });

  it("年龄与 lifeStage 一致，三个生命阶段都有人", () => {
    for (const resident of world.residents) {
      expect(Number.isInteger(resident.age), `${resident.id} 的年龄应为整数`).toBe(true);
      expect(resident.age, `${resident.id} 的年龄不能为负`).toBeGreaterThanOrEqual(0);
      expect(resident.age, `${resident.id} 的年龄不应超过人寿上限`).toBeLessThanOrEqual(120);
      if (resident.age <= CHILD_MAX_AGE) {
        expect(resident.lifeStage, `${resident.age} 岁应为孩童`).toBe("child");
      } else if (resident.age >= ELDER_MIN_AGE) {
        expect(resident.lifeStage, `${resident.age} 岁应为长者`).toBe("elder");
      } else {
        expect(resident.lifeStage, `${resident.age} 岁应为成年`).toBe("adult");
      }
    }
    const stages = new Set(world.residents.map((r) => r.lifeStage));
    expect(stages, "孩童、成年、长者都应存在").toEqual(new Set(["child", "adult", "elder"]));
  });

  it("每名居民都有家庭与住宅，且两者互相一致", () => {
    const households = new Map(world.households.map((h) => [h.id, h] as const));
    const buildingIds = new Set(town.buildings.map((b) => b.id));
    for (const resident of world.residents) {
      const household = households.get(resident.householdId);
      expect(household, `居民 ${resident.id} 的家庭 ${resident.householdId} 必须存在`).toBeDefined();
      expect(resident.homeBuildingId, "住宅 id 应等于其户的住宅").toBe(household!.homeBuildingId);
      expect(buildingIds.has(resident.homeBuildingId), `住宅 ${resident.homeBuildingId} 必须存在于城镇`).toBe(true);
      expect(
        household!.members.some((m) => m.residentId === resident.id),
        `居民 ${resident.id} 应写在其户的成员表里`
      ).toBe(true);
    }
  });

  it("一人一宅：每户独占一栋建筑，且没有空户", () => {
    const homes = world.households.map((h) => h.homeBuildingId);
    expect(new Set(homes).size, "两户不应共享同一栋住宅").toBe(homes.length);
    for (const household of world.households) {
      expect(household.householdSize, `家庭 ${household.id} 不应是空户`).toBeGreaterThanOrEqual(1);
      expect(household.householdSize, "户内人数应等于成员表长度").toBe(household.members.length);
      expect(
        world.residents.filter((r) => r.householdId === household.id).length,
        `家庭 ${household.id} 的居民数应与成员表一致`
      ).toBe(household.members.length);
    }
  });

  it("同 seed 得到同一批人，换 seed 换一批人", () => {
    const input = { seed: world.seed, buildings: town.buildings, targetResidents: 100 };
    const first = generateHouseholds(input);
    const second = generateHouseholds(input);
    expect(JSON.stringify(second.residents), "同 seed 人口必须字节级一致").toBe(JSON.stringify(first.residents));
    expect(JSON.stringify(second.households)).toBe(JSON.stringify(first.households));
    const other = generateHouseholds({ ...input, seed: `${world.seed}:other` });
    expect(JSON.stringify(other.residents), "换 seed 应换掉人口").not.toBe(JSON.stringify(first.residents));
  });

  it("人数落在合理区间且不超过住宅容量", () => {
    const dwellings = town.buildings.filter((b) => deriveHousingCapacity(b).residentialEnabled);
    const capacity = dwellings.reduce((sum, b) => sum + deriveHousingCapacity(b).maxResidents, 0);
    expect(world.residents.length, "人口应达到目标量级").toBeGreaterThanOrEqual(80);
    expect(world.residents.length, "人口不应超过目标量级").toBeLessThanOrEqual(120);
    expect(world.residents.length, "人口不能超过全镇住宅容量").toBeLessThanOrEqual(capacity);
    expect(world.households.length, "家庭数应与人口量级匹配").toBeGreaterThanOrEqual(10);
  });
});
