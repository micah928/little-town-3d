import { describe, expect, it } from "vitest";
import { initializeTownSimulation } from "../../../src/simulation/initialize-town-simulation";
import { buildLocationIndex } from "../../../src/simulation/locations";
import type { DailySchedule, ScheduleTemplate } from "../../../src/simulation/schedules";
import {
  OCCUPATION_DEFINITIONS,
} from "../../../src/simulation/occupations";
import {
  SCHEDULE_TEMPLATES,
  TEMPLATES_BY_ID,
  scheduleTemplateOf,
  validateSchedule,
  validateSchedules,
  validateWorkAgainstOpeningHours,
} from "../../../src/simulation/schedules";
import { DEFAULT_TOWN_CONFIG } from "../../../src/world/config";
import { generateTown } from "../../../src/world/generation";

const town = generateTown({
  config: { ...DEFAULT_TOWN_CONFIG, stylePreset: "northern-song-bianjing" as const, seed: "little-town-001" },
});
const world = initializeTownSimulation(town, { targetResidents: 100 }).world;
const locations = buildLocationIndex(town);

const cloneSchedule = (schedule: DailySchedule): DailySchedule =>
  JSON.parse(JSON.stringify(schedule)) as DailySchedule;

describe("日程校验", () => {
  it("生成的整城日程没有任何问题", () => {
    const result = validateSchedules(world.schedules, locations);
    expect(result.issues, "整城日程不应有缺口、重叠或未知地点").toEqual([]);
    expect(result.valid, "校验结论应为通过").toBe(true);
    expect(world.scheduleIssues, "初始化世界时记录的日程问题").toEqual([]);
    expect(world.schedules.length, "每名居民一份日程").toBe(world.residents.length);
  });

  it("时段之间的缺口会被识别", () => {
    const schedule = cloneSchedule(world.schedules[0]);
    schedule.entries[1].startMinute += 1;
    const issues = validateSchedule(schedule, locations);
    expect(issues.length, "缺口应产生问题记录").toBeGreaterThan(0);
    expect(issues.some((issue) => issue.message.includes("gap or overlap")), "问题文案应指出缺口或重叠").toBe(true);
    expect(issues.every((issue) => issue.scheduleId === schedule.id), "问题应回指日程").toBe(true);
  });

  it("未知地点会被识别", () => {
    const schedule = cloneSchedule(world.schedules[0]);
    schedule.entries[0].locationId = "location-nowhere";
    const issues = validateSchedule(schedule, locations);
    expect(issues.some((issue) => issue.message.includes("unknown location location-nowhere")), "应指出未知地点").toBe(
      true
    );
    expect(issues[0].entryId, "问题应回指时段").toBe(schedule.entries[0].id);
  });

  it("首末边界与空日程会被识别", () => {
    const shifted = cloneSchedule(world.schedules[0]);
    shifted.entries[0].startMinute = 1;
    const issues = validateSchedule(shifted, locations);
    expect(issues.some((issue) => issue.message.includes("expected 0")), "首段不从 0 开始应被发现").toBe(true);

    const truncated = cloneSchedule(world.schedules[0]);
    truncated.entries[truncated.entries.length - 1].endMinute = 1439;
    const truncatedIssues = validateSchedule(truncated, locations);
    expect(truncatedIssues.some((issue) => issue.message.includes("expected 1440")), "末段未覆盖到 24:00").toBe(true);

    const empty: DailySchedule = { id: "schedule-empty", residentId: "res-0000", entries: [] };
    const emptyIssues = validateSchedule(empty, locations);
    expect(emptyIssues, "空日程只报告一条问题").toHaveLength(1);
    expect(emptyIssues[0].message).toBe("schedule has no entries");
  });

  it("校验是只读的", () => {
    const schedule = cloneSchedule(world.schedules[0]);
    const before = JSON.stringify(schedule);
    validateSchedule(schedule, locations);
    validateSchedules([schedule], locations);
    expect(JSON.stringify(schedule), "校验不应修改日程").toBe(before);
  });

  it("工作时段必须落在营业时间内", () => {
    const employed = world.residents.filter((resident) => resident.workplaceId);
    expect(employed.length, "城内应有在业居民").toBeGreaterThan(0);
    const resident = employed[0];
    const entry = (startMinute: number, endMinute: number, activity: "working" | "eating") => ({
      id: "e-test",
      startMinute,
      endMinute,
      activity,
      locationId: resident.homeBuildingId,
      description: "测试时段",
    });

    const inside: DailySchedule = {
      id: "schedule-inside",
      residentId: resident.id,
      entries: [entry(480, 720, "working")],
    };
    expect(validateWorkAgainstOpeningHours(resident, inside, 420, 1080), "营业时间内当值不应报错").toEqual([]);

    const outside: DailySchedule = {
      id: "schedule-outside",
      residentId: resident.id,
      entries: [entry(360, 720, "working")],
    };
    const issues = validateWorkAgainstOpeningHours(resident, outside, 420, 1080);
    expect(issues, "提前开工应报一条问题").toHaveLength(1);
    expect(issues[0].message).toBe("working 360-720 outside 420-1080");
    expect(issues[0].residentId).toBe(resident.id);

    const leisure: DailySchedule = {
      id: "schedule-leisure",
      residentId: resident.id,
      entries: [entry(360, 420, "eating")],
    };
    expect(validateWorkAgainstOpeningHours(resident, leisure, 420, 1080), "非工作活动不受营业时间约束").toEqual([]);
  });

  it("日程模板覆盖每个职业且整天连续", () => {
    for (const definition of OCCUPATION_DEFINITIONS) {
      expect(
        TEMPLATES_BY_ID.has(definition.dailyScheduleTemplateId),
        `职业 ${definition.id} 的模板 ${definition.dailyScheduleTemplateId} 必须存在`
      ).toBe(true);
      const resident = { ...world.residents[0], occupationId: definition.id };
      expect(scheduleTemplateOf(resident), `职业 ${definition.id} 应映射回自己的模板`).toBe(
        definition.dailyScheduleTemplateId
      );
    }
    expect(scheduleTemplateOf({ ...world.residents[0], occupationId: "no-such-occupation" })).toBe("ordinary");
    expect(scheduleTemplateOf({ ...world.residents[0], occupationId: undefined })).toBe("ordinary");

    for (const template of SCHEDULE_TEMPLATES as ScheduleTemplate[]) {
      expect(template.blocks[0].startMinute, `模板 ${template.id} 应从 00:00 起`).toBe(0);
      expect(template.blocks[template.blocks.length - 1].endMinute, `模板 ${template.id} 应到 24:00`).toBe(1440);
      for (let index = 1; index < template.blocks.length; index++) {
        expect(template.blocks[index].startMinute, `模板 ${template.id} 第 ${index} 段应衔接`).toBe(
          template.blocks[index - 1].endMinute
        );
      }
    }
  });

  it("有员工的营业场所，当班时段全部落在自身营业时间内", () => {
    const scheduleByResident = new Map(world.schedules.map((schedule) => [schedule.residentId, schedule] as const));
    const residentById = new Map(world.residents.map((resident) => [resident.id, resident] as const));
    let checkedWorkplaces = 0;
    let checkedShifts = 0;
    for (const workplace of world.workplaces) {
      const hours = workplace.openingHours[0];
      if (!hours || workplace.staffIds.length === 0) continue;
      checkedWorkplaces++;
      for (const staffId of workplace.staffIds) {
        const resident = residentById.get(staffId);
        const schedule = scheduleByResident.get(staffId);
        expect(resident, `工作点 ${workplace.id} 的员工 ${staffId} 应是真实居民`).toBeDefined();
        expect(schedule, `工作点 ${workplace.id} 的员工 ${staffId} 应有日程`).toBeDefined();
        const issues = validateWorkAgainstOpeningHours(resident!, schedule!, hours.openMinute, hours.closeMinute);
        expect(
          issues,
          `工作点 ${workplace.id}（${hours.openMinute}-${hours.closeMinute}）的当班时段应与营业时间一致`
        ).toEqual([]);
        checkedShifts++;
      }
    }
    expect(checkedWorkplaces, "应检查到有员工的营业场所").toBeGreaterThan(0);
    expect(checkedShifts, "应检查到多段当班时间").toBeGreaterThan(0);
  });
});
