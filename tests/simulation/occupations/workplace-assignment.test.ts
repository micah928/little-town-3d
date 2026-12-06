import { describe, expect, it } from "vitest";
import { initializeTownSimulation } from "../../../src/simulation/initialize-town-simulation";
import { OCCUPATIONS_BY_ID, OCCUPATION_DEFINITIONS, isValidPost } from "../../../src/simulation/occupations";
import { DEFAULT_TOWN_CONFIG } from "../../../src/world/config";
import { generateTown } from "../../../src/world/generation";

const TARGET = 100;
const town = generateTown({
  config: { ...DEFAULT_TOWN_CONFIG, stylePreset: "northern-song-bianjing" as const, seed: "little-town-001" },
});
const world = initializeTownSimulation(town, { targetResidents: TARGET }).world;
const residentsById = new Map(world.residents.map((r) => [r.id, r] as const));
const workplacesById = new Map(world.workplaces.map((w) => [w.id, w] as const));

describe("岗位分配", () => {
  it("儿童与长者不占正式岗位", () => {
    for (const resident of world.residents) {
      if (resident.lifeStage === "child") {
        expect(resident.occupationId, `孩童 ${resident.id} 的职业标记`).toBe("child");
        expect(resident.workplaceId, `孩童 ${resident.id} 不应有岗位`).toBeUndefined();
      }
      if (resident.lifeStage === "elder") {
        expect(resident.occupationId, `长者 ${resident.id} 的职业标记`).toBe("elder");
        expect(resident.workplaceId, `长者 ${resident.id} 不应有岗位`).toBeUndefined();
      }
    }
    for (const workplace of world.workplaces) {
      for (const staffId of workplace.staffIds) {
        const resident = residentsById.get(staffId);
        expect(resident, `岗位 ${workplace.id} 的员工必须是真实居民`).toBeDefined();
        expect(resident!.lifeStage, `岗位 ${workplace.id} 不应雇童工或长者`).toBe("adult");
      }
    }
  });

  it("岗位指向真实工作点且双向可查", () => {
    for (const resident of world.residents) {
      if (!resident.workplaceId) continue;
      const workplace = workplacesById.get(resident.workplaceId);
      expect(workplace, `居民 ${resident.id} 的岗位 ${resident.workplaceId} 必须存在`).toBeDefined();
      expect(workplace!.staffIds, `居民 ${resident.id} 应写在岗位名册里`).toContain(resident.id);
      expect(resident.occupationId, "有岗位就必须有职业").toBeDefined();
      expect(isValidPost(resident.occupationId!), `职业 ${resident.occupationId} 应在定义表里`).toBe(true);
    }
    for (const workplace of world.workplaces) {
      for (const staffId of workplace.staffIds) {
        expect(residentsById.get(staffId)!.workplaceId, `员工 ${staffId} 的岗位应回指 ${workplace.id}`).toBe(
          workplace.id
        );
      }
    }
  });

  it("在岗人数不超过容量且名册无重复", () => {
    for (const workplace of world.workplaces) {
      expect(workplace.staffIds.length, `岗位 ${workplace.id} 超出容量 ${workplace.capacity}`).toBeLessThanOrEqual(
        workplace.capacity
      );
      expect(new Set(workplace.staffIds).size, `岗位 ${workplace.id} 名册有重复员工`).toBe(
        workplace.staffIds.length
      );
    }
    const staffTotal = world.workplaces.reduce((sum, w) => sum + w.staffIds.length, 0);
    expect(staffTotal, "在岗总人数应为正").toBeGreaterThan(0);
    expect(new Set(world.workplaces.flatMap((w) => w.staffIds)).size, "一人只能占一个岗位").toBe(staffTotal);
  });

  it("雇佣统计自洽", () => {
    const staffTotal = world.workplaces.reduce((sum, w) => sum + w.staffIds.length, 0);
    const adults = world.residents.filter((r) => r.lifeStage === "adult");
    const employment = world.employment;
    expect(employment.employed, "在业人数应等于在岗名册总数").toBe(staffTotal);
    expect(
      employment.homemakers + employment.unemployedAdults + employment.employed,
      "就业、家务、失业应覆盖全部成年人"
    ).toBe(adults.length);
    expect(employment.unfilledSlots, "空岗数应等于总槽位减去在岗人数").toBe(employment.slotsTotal - staffTotal);
    expect(employment.slotsTotal, "槽位总数应为正").toBeGreaterThan(0);
    expect(employment.unfilledSlots, "空岗数不为负").toBeGreaterThanOrEqual(0);
  });

  it("每家商铺与作坊至少有一名员工", () => {
    expect(world.businesses.length, "城内应有商业主体").toBeGreaterThan(0);
    for (const business of world.businesses) {
      const workplace = world.workplaces.find((w) => w.buildingId === business.buildingId);
      expect(workplace, `商业 ${business.id} 应有工作点`).toBeDefined();
      expect(workplace!.staffIds.length, `商业 ${business.name} 至少应有一名员工`).toBeGreaterThanOrEqual(1);
    }
  });

  it("招聘遵守职业的适龄区间", () => {
    for (const resident of world.residents) {
      if (!resident.occupationId || !resident.workplaceId) continue;
      const definition = OCCUPATIONS_BY_ID.get(resident.occupationId);
      expect(definition, `职业 ${resident.occupationId} 应有定义`).toBeDefined();
      expect(
        resident.age,
        `${resident.name} 的年龄不应低于 ${resident.occupationId} 的下限 ${definition!.suitableAge.min}`
      ).toBeGreaterThanOrEqual(definition!.suitableAge.min);
      expect(
        resident.age,
        `${resident.name} 的年龄不应超过 ${resident.occupationId} 的上限 ${definition!.suitableAge.max}`
      ).toBeLessThanOrEqual(definition!.suitableAge.max);
    }
  });

  it("每名居民的职业状态都可解释", () => {
    const known = new Set(OCCUPATION_DEFINITIONS.map((o) => o.id));
    for (const resident of world.residents) {
      expect(resident.occupationId, `居民 ${resident.id} 应被标注职业状态`).toBeDefined();
      expect(known.has(resident.occupationId!), `职业 ${resident.occupationId} 应在定义表里`).toBe(true);
      if (resident.lifeStage !== "adult") continue;
      if (resident.occupationId === "homemaker" || resident.occupationId === "unemployed") continue;
      expect(resident.workplaceId, `有正式职业的成年人 ${resident.id} 必须有岗位`).toBeDefined();
    }
  });

  it("商业记录完整，营业时间由当班者推导并同步到工作点", () => {
    expect(world.businesses.length, "城内应有商业主体").toBeGreaterThan(0);
    const staffedBuildings = new Set(
      world.workplaces
        .filter((workplace) => workplace.buildingId !== undefined && workplace.staffIds.length > 0)
        .map((workplace) => workplace.buildingId)
    );
    expect(
      world.businesses.filter((business) => !staffedBuildings.has(business.buildingId)).length,
      "每条商业都应至少有一名东家或伙计"
    ).toBe(0);
    for (const business of world.businesses) {
      expect(business.buildingId, `商业 ${business.id} 应依托真实建筑`).toBeTruthy();
      expect(business.name.length, `商业 ${business.id} 应有招牌名`).toBeGreaterThan(0);
      expect(business.type.length, `商业 ${business.id} 应有经营类型`).toBeGreaterThan(0);
      expect(business.capacity, `商业 ${business.id} 至少提供一个岗位`).toBeGreaterThanOrEqual(1);
      expect(
        business.ownerIds.length + business.employeeIds.length,
        `商业 ${business.name} 应至少有一名东家或伙计`
      ).toBeGreaterThanOrEqual(1);
      const hours = business.openingHours[0];
      expect(hours, `商业 ${business.name} 应有营业时间`).toBeDefined();
      expect(hours.openMinute, `商业 ${business.name} 的开门时间不应为负`).toBeGreaterThanOrEqual(0);
      expect(hours.closeMinute, `商业 ${business.name} 的打烊时间不应超过 24:00`).toBeLessThanOrEqual(1440);
      expect(hours.closeMinute, `商业 ${business.name} 的打烊应晚于开门`).toBeGreaterThan(hours.openMinute);
      const workplace = world.workplaces.find((candidate) => candidate.buildingId === business.buildingId);
      expect(workplace, `商业 ${business.name} 应有对应工作点`).toBeDefined();
      expect(workplace!.openingHours[0], `商业 ${business.name} 的营业时间应与工作点同步`).toEqual(hours);
    }
  });
});
