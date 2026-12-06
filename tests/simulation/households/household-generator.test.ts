import { describe, expect, it } from "vitest";
import { RELATION_LABELS, deriveHousingCapacity, generateHouseholds } from "../../../src/simulation/households";
import { DEFAULT_TOWN_CONFIG } from "../../../src/world/config";
import { generateTown } from "../../../src/world/generation";

const TARGET = 100;
const TOWN_CONFIG = {
  ...DEFAULT_TOWN_CONFIG,
  stylePreset: "northern-song-bianjing" as const,
  seed: "little-town-001",
};
const town = generateTown({ config: TOWN_CONFIG });
const { households, residents, report } = generateHouseholds({
  seed: "little-town-001:population",
  buildings: town.buildings,
  targetResidents: TARGET,
});
const buildings = new Map(town.buildings.map((b) => [b.id, b] as const));
const residentsById = new Map(residents.map((r) => [r.id, r] as const));

describe("家庭生成器", () => {
  it("家庭 ID 唯一且按顺序编号", () => {
    const ids = households.map((h) => h.id);
    expect(ids.length, "应生成家庭").toBeGreaterThan(0);
    expect(new Set(ids).size, "家庭 ID 必须唯一").toBe(ids.length);
    households.forEach((household, index) => {
      expect(household.id, `第 ${index} 户的编号`).toBe(`hh-${String(index).padStart(3, "0")}`);
      expect(household.name.endsWith("家"), `户名 ${household.name} 应以「家」结尾`).toBe(true);
    });
  });

  it("成员都真实存在并回指本户", () => {
    for (const household of households) {
      expect(household.members.length, `家庭 ${household.id} 不应是空户`).toBeGreaterThan(0);
      for (const member of household.members) {
        const resident = residentsById.get(member.residentId);
        expect(resident, `成员 ${member.residentId} 必须存在`).toBeDefined();
        expect(resident!.householdId, "居民的 householdId 应回指本户").toBe(household.id);
        expect(resident!.homeBuildingId, "居民住在该户的宅子里").toBe(household.homeBuildingId);
      }
    }
    const memberIds = households.flatMap((h) => h.members.map((m) => m.residentId));
    expect(new Set(memberIds).size, "一名居民只能属于一户").toBe(memberIds.length);
    expect(memberIds.length, "所有居民都应被编入家庭").toBe(residents.length);
  });

  it("每户人数不超过住宅容量", () => {
    for (const household of households) {
      const house = buildings.get(household.homeBuildingId);
      expect(house, `住宅 ${household.homeBuildingId} 必须存在`).toBeDefined();
      const capacity = deriveHousingCapacity(house!);
      expect(capacity.residentialEnabled, "住人的建筑必须是住宅").toBe(true);
      expect(household.householdSize, `家庭 ${household.id} 超出容量`).toBeLessThanOrEqual(capacity.maxResidents);
      expect(household.householdSize, "户内人数应等于成员表长度").toBe(household.members.length);
    }
  });

  it("每户恰好一位家主", () => {
    for (const household of households) {
      const heads = household.members.filter((m) => m.relationToHead === "head");
      expect(heads, `家庭 ${household.id} 应有且只有一个家主`).toHaveLength(1);
      expect(household.members[0].relationToHead, "家主应排在成员表首位").toBe("head");
    }
  });

  it("容量报告与实际生成结果自洽", () => {
    expect(report.generatedResidents, "报告人数应等于实际居民数").toBe(residents.length);
    expect(report.householdCount, "报告户数应等于实际户数").toBe(households.length);
    expect(report.targetResidents).toBe(TARGET);
    expect(report.totalCapacity, "住宅总容量应为正").toBeGreaterThan(0);
    expect(report.totalCapacity, "总容量不应小于已生成人口").toBeGreaterThanOrEqual(residents.length);
    expect(report.residentialBuildings, "民居数量应等于世界中可住人建筑数").toBe(
      town.buildings.filter((b) => deriveHousingCapacity(b).residentialEnabled).length
    );
    expect(report.note.length, "报告应说明人口上限原因").toBeGreaterThan(0);
    if (residents.length >= TARGET) {
      expect(report.limitedBy, "达到目标人数时停止原因是 target").toBe("target");
    } else {
      expect(report.limitedBy, "未达目标时停止原因是 housing").toBe("housing");
    }
  });

  it("成员关系标签合法且配偶至多一人", () => {
    const labels = Object.keys(RELATION_LABELS);
    for (const household of households) {
      for (const member of household.members) {
        expect(labels, `关系 ${member.relationToHead} 应是已知关系`).toContain(member.relationToHead);
      }
      expect(
        household.members.filter((m) => m.relationToHead === "spouse").length,
        `家庭 ${household.id} 不应有两位配偶`
      ).toBeLessThanOrEqual(1);
    }
  });

  it("目标人数是硬上限，户数不超过可用民居", () => {
    const houses = town.buildings.filter((b) => deriveHousingCapacity(b).residentialEnabled);
    expect(residents.length, "生成人数不得超过目标").toBeLessThanOrEqual(TARGET);
    expect(households.length, "户数不得超过民居数").toBeLessThanOrEqual(houses.length);
    expect(new Set(households.map((h) => h.homeBuildingId)).size, "一栋民居只容一户").toBe(households.length);
  });
});
