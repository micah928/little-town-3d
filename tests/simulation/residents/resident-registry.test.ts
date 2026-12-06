import { describe, expect, it } from "vitest";
import { deriveHousingCapacity } from "../../../src/simulation/households";
import type { Resident } from "../../../src/simulation/residents";
import { ResidentRegistry, createResident } from "../../../src/simulation/residents";
import { DEFAULT_TOWN_CONFIG } from "../../../src/world/config";
import { generateTown } from "../../../src/world/generation";
import { initializeTownSimulation } from "../../../src/simulation/initialize-town-simulation";

const SEED = "little-town-001:population";

const resident = (index: number, householdId: string, homeBuildingId: string): Resident =>
  createResident({
    seed: SEED,
    index,
    householdId,
    homeBuildingId,
    age: 30 + index,
    role: "head",
  });

const residents: Resident[] = [
  resident(0, "hh-000", "bldg-0001"),
  resident(1, "hh-000", "bldg-0001"),
  resident(2, "hh-000", "bldg-0001"),
  resident(3, "hh-001", "bldg-0002"),
  resident(4, "hh-001", "bldg-0002"),
];

const registry = new ResidentRegistry(residents);

describe("ResidentRegistry 索引", () => {
  it("size 与 all 覆盖全部居民", () => {
    expect(registry.size, "五名居民应全部登记").toBe(residents.length);
    expect(registry.all(), "all 返回全部居民").toHaveLength(residents.length);
    for (const item of residents) {
      expect(registry.byId(item.id), `按 id 应能取回 ${item.id}`).toEqual(item);
    }
  });

  it("未知 id 与未知分组返回安全空值", () => {
    expect(registry.byId("res-9999"), "未知 id 返回 undefined").toBeUndefined();
    expect(registry.byHousehold("hh-999"), "未知家庭返回空数组").toEqual([]);
    expect(registry.byHomeBuilding("bldg-9999"), "未知住宅返回空数组").toEqual([]);
  });

  it("byHousehold 分组完整且互不串户", () => {
    expect(registry.byHousehold("hh-000").map((r) => r.id), "hh-000 的成员").toEqual([
      "res-0000",
      "res-0001",
      "res-0002",
    ]);
    expect(registry.byHousehold("hh-001").map((r) => r.id), "hh-001 的成员").toEqual(["res-0003", "res-0004"]);
    const grouped = new Set(["hh-000", "hh-001"].flatMap((id) => registry.byHousehold(id).map((r) => r.id)));
    expect(grouped.size, "两名户主不应串户").toBe(residents.length);
    for (const id of ["hh-000", "hh-001"]) {
      for (const member of registry.byHousehold(id)) {
        expect(member.householdId, `${member.id} 应属于 ${id}`).toBe(id);
      }
    }
  });

  it("byHomeBuilding 分组与住宅一致", () => {
    expect(registry.byHomeBuilding("bldg-0001").map((r) => r.id)).toEqual(["res-0000", "res-0001", "res-0002"]);
    expect(registry.byHomeBuilding("bldg-0002").map((r) => r.id)).toEqual(["res-0003", "res-0004"]);
    for (const buildingId of ["bldg-0001", "bldg-0002"]) {
      for (const member of registry.byHomeBuilding(buildingId)) {
        expect(member.homeBuildingId, `${member.id} 应住在 ${buildingId}`).toBe(buildingId);
      }
    }
  });

  it("注册表是构造时的快照", () => {
    const source = [resident(10, "hh-002", "bldg-0003")];
    const snapshot = new ResidentRegistry(source);
    source.push(resident(11, "hh-002", "bldg-0003"));
    expect(snapshot.size, "构造后追加源数组不应改变注册表").toBe(1);
    expect(snapshot.byHousehold("hh-002"), "分组同样冻结").toHaveLength(1);
  });

  it("真实人口里每户成员与 household.members 一一对应", () => {
    const town = generateTown({
      config: { ...DEFAULT_TOWN_CONFIG, stylePreset: "northern-song-bianjing" as const, seed: "little-town-001" },
    });
    const sim = initializeTownSimulation(town, { targetResidents: 100 });
    const world = sim.world;
    const live = new ResidentRegistry(world.residents);
    expect(live.size, "注册表应覆盖全部居民").toBe(world.residents.length);
    for (const household of world.households) {
      const members = live.byHousehold(household.id).map((r) => r.id).sort();
      const declared = household.members.map((m) => m.residentId).sort();
      expect(members, `家庭 ${household.id} 的分组成员应与成员表一致`).toEqual(declared);
      expect(household.householdSize).toBe(declared.length);
      expect(deriveHousingCapacity(town.buildings.find((b) => b.id === household.homeBuildingId)!).residentialEnabled, "住人的建筑必须是住宅").toBe(true);
    }
  });
});
