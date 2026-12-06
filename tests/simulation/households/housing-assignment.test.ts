import { describe, expect, it } from "vitest";
import { deriveHousingCapacity, generateHouseholds } from "../../../src/simulation/households";
import { initializeTownSimulation } from "../../../src/simulation/initialize-town-simulation";
import type { Building } from "../../../src/world/types";
import { DEFAULT_TOWN_CONFIG } from "../../../src/world/config";
import { generateTown } from "../../../src/world/generation";

const TARGET = 100;
const town = generateTown({
  config: { ...DEFAULT_TOWN_CONFIG, stylePreset: "northern-song-bianjing" as const, seed: "little-town-001" },
});
const world = initializeTownSimulation(town, { targetResidents: TARGET }).world;
const dwellings = town.buildings.filter((b) => deriveHousingCapacity(b).residentialEnabled);
const houses = town.buildings.filter((b) => b.historical?.archetype === "house");
const mansions = town.buildings.filter((b) => b.historical?.archetype === "courtyard-mansion");
const buildings = new Map(town.buildings.map((b) => [b.id, b] as const));

describe("住宅分配与容量", () => {
  it("非住宅建筑不提供居住容量", () => {
    const nonHouses = town.buildings.filter((b) => !deriveHousingCapacity(b).residentialEnabled);
    expect(nonHouses.length, "城内应有非住宅建筑").toBeGreaterThan(0);
    for (const building of nonHouses.slice(0, 25)) {
      const capacity = deriveHousingCapacity(building);
      expect(capacity.buildingId, "容量报告应回指建筑").toBe(building.id);
      expect(capacity.residentialEnabled, `非住宅 ${building.id} 不应住人`).toBe(false);
      expect(capacity.maxResidents, "非住宅容量为 0").toBe(0);
      expect(capacity.householdCapacity, "非住宅不能安置家庭").toBe(0);
      expect(capacity.source).toBe("none");
    }
  });

  it("每栋民居容量落在 4-7 人且只容一户", () => {
    expect(houses.length, "城内应有民居").toBeGreaterThan(0);
    for (const house of houses) {
      const capacity = deriveHousingCapacity(house);
      expect(capacity.source, "民居来源标记").toBe("house");
      expect(capacity.residentialEnabled).toBe(true);
      expect(capacity.householdCapacity, "一栋民居只容一户").toBe(1);
      expect(capacity.maxResidents, `民居 ${house.id} 容量下限`).toBeGreaterThanOrEqual(4);
      expect(capacity.maxResidents, `民居 ${house.id} 容量上限`).toBeLessThanOrEqual(7);
    }
  });

  it("四合院宅邸提供更大的居住容量", () => {
    expect(mansions.length, "城内应有多座四合院宅邸").toBe(3);
    for (const mansion of mansions) {
      const capacity = deriveHousingCapacity(mansion);
      expect(capacity.source).toBe("mansion");
      expect(capacity.residentialEnabled).toBe(true);
      expect(capacity.householdCapacity).toBe(1);
      expect(capacity.maxResidents).toBeGreaterThanOrEqual(8);
    }
  });

  it("一人一宅：每户独占一栋民居", () => {
    const homes = world.households.map((h) => h.homeBuildingId);
    expect(new Set(homes).size, "两户不能共用一宅").toBe(homes.length);
    const dwellingIds = new Set(dwellings.map((h) => h.id));
    for (const home of homes) {
      expect(dwellingIds.has(home), `${home} 必须是民居`).toBe(true);
    }
  });

  it("户内人数不超过该宅容量，总人口不超过全镇容量", () => {
    let total = 0;
    for (const household of world.households) {
      const building = buildings.get(household.homeBuildingId);
      expect(building, `住宅 ${household.homeBuildingId} 必须存在`).toBeDefined();
      const capacity = deriveHousingCapacity(building!);
      expect(household.householdSize, `家庭 ${household.id} 超出容量`).toBeLessThanOrEqual(capacity.maxResidents);
    }
    for (const house of dwellings) total += deriveHousingCapacity(house).maxResidents;
    expect(world.residents.length, "人口不得超过住宅总容量").toBeLessThanOrEqual(total);
  });

  it("每名居民的住宅都属于其户且是民居", () => {
    const households = new Map(world.households.map((h) => [h.id, h] as const));
    const houseIds = new Set(dwellings.map((h) => h.id));
    for (const resident of world.residents) {
      const household = households.get(resident.householdId);
      expect(household, `居民 ${resident.id} 的家庭必须存在`).toBeDefined();
      expect(resident.homeBuildingId, "居民住址应等于其户住址").toBe(household!.homeBuildingId);
      expect(houseIds.has(resident.homeBuildingId), `${resident.homeBuildingId} 应是民居`).toBe(true);
    }
  });

  it("容量报告说明人口为什么停在这个数量", () => {
    const report = world.capacityReport;
    expect(report.generatedResidents, "报告人数应等于居民数").toBe(world.residents.length);
    expect(report.householdCount, "报告户数应等于户数").toBe(world.households.length);
    expect(report.residentialBuildings, "报告民居数应等于可住人建筑总数").toBe(dwellings.length);
    expect(report.totalCapacity, "报告容量应覆盖已生成人口").toBeGreaterThanOrEqual(world.residents.length);
    if (report.generatedResidents < report.targetResidents) {
      expect(report.limitedBy, "未达目标时按住宅容量停止").toBe("housing");
    } else {
      expect(report.limitedBy, "达到目标时按目标停止").toBe("target");
    }
    expect(report.note.length).toBeGreaterThan(0);
  });

  it("没有历史标记的现代建筑按 type 认定为住宅", () => {
    const { historical, ...modernShape } = houses[0];
    expect(historical, "样本民居应带历史标记").toBeDefined();
    const modernHouse: Building = { ...modernShape, type: "house" };
    const capacity = deriveHousingCapacity(modernHouse);
    expect(capacity.residentialEnabled, "现代 house 类型应可住人").toBe(true);
    expect(capacity.maxResidents).toBeGreaterThanOrEqual(4);
    const shop: Building = { ...modernShape, type: "shop" };
    expect(deriveHousingCapacity(shop).residentialEnabled, "现代 shop 类型不应住人").toBe(false);

    const generated = generateHouseholds({
      seed: world.seed,
      buildings: town.buildings,
      targetResidents: TARGET,
    });
    expect(generated.report.householdCount, "生成器与初始化器应得到同样的户数").toBe(world.households.length);
  });
});
