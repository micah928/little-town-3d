import { describe, expect, it } from "vitest";
import {
  CHILD_MAX_AGE,
  ELDER_MIN_AGE,
  GIVEN_NAMES_FEMALE,
  GIVEN_NAMES_NEUTRAL,
  createResident,
  generateResidentName,
  lifeStageForAge,
  type ResidentSeedInput,
} from "../../../src/simulation/residents";

const SEED = "little-town-001:population";

const baseInput = (index: number): ResidentSeedInput => ({
  seed: SEED,
  index,
  householdId: "hh-000",
  homeBuildingId: "bldg-0001",
  age: 30,
  role: "head",
});

describe("居民生成器", () => {
  it("ID 由全局索引决定且唯一", () => {
    const ids = [0, 1, 2, 9, 10, 42, 999].map((index) => createResident(baseInput(index)).id);
    expect(new Set(ids).size, "不同索引不应产出相同 ID").toBe(ids.length);
    expect(createResident(baseInput(0)).id, "索引 0 补零到四位").toBe("res-0000");
    expect(createResident(baseInput(42)).id).toBe("res-0042");
    expect(createResident(baseInput(999)).id).toBe("res-0999");
    expect(createResident(baseInput(7)).id, "同一索引重复生成 ID 不变").toBe(createResident(baseInput(7)).id);
  });

  it("姓名非空且来自确定性姓名生成器", () => {
    for (let index = 0; index < 20; index++) {
      const resident = createResident(baseInput(index));
      const male = generateResidentName(SEED, index, false);
      const female = generateResidentName(SEED, index, true);
      expect(resident.name.length, `居民 ${resident.id} 必须有姓名`).toBeGreaterThanOrEqual(2);
      expect(/^[\u4e00-\u9fa5]{2,4}$/.test(resident.name), `姓名 ${resident.name} 应为中文字符`).toBe(true);
      expect([male.full, female.full], `姓名 ${resident.name} 应可复现`).toContain(resident.name);
    }
  });

  it("年龄合法且 lifeStage 与年龄一致", () => {
    expect(lifeStageForAge(0), "0 岁是孩童").toBe("child");
    expect(lifeStageForAge(CHILD_MAX_AGE)).toBe("child");
    expect(lifeStageForAge(CHILD_MAX_AGE + 1), "成年从 18 岁开始").toBe("adult");
    expect(lifeStageForAge(ELDER_MIN_AGE - 1)).toBe("adult");
    expect(lifeStageForAge(ELDER_MIN_AGE), "60 岁起是长者").toBe("elder");
    for (let age = 0; age <= 90; age += 5) {
      const resident = createResident({ ...baseInput(age), age });
      expect(resident.age, `输入年龄 ${age} 应原样保留`).toBe(age);
      expect(resident.lifeStage, `${age} 岁的生命阶段`).toBe(lifeStageForAge(age));
      expect(Number.isInteger(resident.age), "年龄必须是整数").toBe(true);
    }
  });

  it("相同 seed + index 产出完全相同的居民", () => {
    const a = createResident(baseInput(11));
    const b = createResident(baseInput(11));
    expect(JSON.stringify(a), "同一输入必须字节级一致").toBe(JSON.stringify(b));
    expect(createResident(baseInput(12)).id, "不同索引是不同的人").not.toBe(a.id);
    const otherSeed = createResident({ ...baseInput(11), seed: "other-town:population" });
    expect(otherSeed.id, "换 seed 仍按索引编号").toBe(a.id);
    const namesA = Array.from({ length: 30 }, (_, index) => createResident(baseInput(index)).name).join(",");
    const namesB = Array.from({ length: 30 }, (_, index) =>
      createResident({ ...baseInput(index), seed: "other-town:population" }).name
    ).join(",");
    expect(namesA, "换 seed 应换掉一批姓名").not.toBe(namesB);
  });

  it("配偶角色只从女性姓名池取名", () => {
    const femalePool = new Set<string>([...GIVEN_NAMES_FEMALE, ...GIVEN_NAMES_NEUTRAL]);
    for (let index = 0; index < 40; index++) {
      const spouse = createResident({ ...baseInput(index), age: 32, role: "spouse" });
      expect(femalePool.has(spouse.name.slice(1)), `主妇 ${spouse.name} 应来自女性名字池`).toBe(true);
      expect(spouse.profile.role, "主妇的角色文案").toBe("主妇");
    }
  });

  it("profile 完整且外观预设与年龄匹配", () => {
    const child = createResident({ ...baseInput(1), age: 8, role: "child" });
    expect(child.profile.appearancePreset, "儿童使用儿童外观").toBe("child");
    const elder = createResident({ ...baseInput(2), age: 66, role: "parent" });
    expect(elder.profile.appearancePreset, "长者使用长者外观").toBe("elder");
    for (let index = 3; index < 23; index++) {
      const adult = createResident({ ...baseInput(index), age: 35 });
      expect(["plain", "merchant", "artisan", "boatman"], `成年人 ${adult.id} 的外观预设`).toContain(
        adult.profile.appearancePreset
      );
      expect(adult.profile.role.length, "角色文案非空").toBeGreaterThan(0);
      expect(adult.profile.description.length, "描述非空").toBeGreaterThan(0);
      expect(adult.profile.personalityTags.length, "性格标签 1-3 个").toBeGreaterThanOrEqual(1);
      expect(adult.profile.personalityTags.length).toBeLessThanOrEqual(3);
      expect(new Set(adult.profile.personalityTags).size, "性格标签不重复").toBe(
        adult.profile.personalityTags.length
      );
    }
  });

  it("家庭与住宅字段直接来自输入，职业位留给分配阶段", () => {
    const resident = createResident({
      ...baseInput(5),
      householdId: "hh-007",
      homeBuildingId: "bldg-0042",
      age: 28,
      role: "relative",
    });
    expect(resident.householdId, "家庭 id 原样保留").toBe("hh-007");
    expect(resident.homeBuildingId, "住宅 id 原样保留").toBe("bldg-0042");
    expect(resident.occupationId, "生成阶段不指派职业").toBeUndefined();
    expect(resident.workplaceId, "生成阶段不指派岗位").toBeUndefined();
    expect(resident.scheduleId, "日程由日程生成器回填").toBe("");
    expect(resident.profile.role, "亲眷的角色文案").toBe("寄居亲眷");
  });
});
