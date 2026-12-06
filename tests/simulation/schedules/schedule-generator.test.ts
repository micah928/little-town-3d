import { describe, expect, it } from "vitest";
import { initializeTownSimulation } from "../../../src/simulation/initialize-town-simulation";
import { buildLocationIndex } from "../../../src/simulation/locations";
import { applyFamilyOutings } from "../../../src/simulation/schedules/family-outings";
import type { ActivityType } from "../../../src/simulation/schedules";
import {
  entryAt,
  generateSchedules,
  nextEntry,
  scheduleSignature,
} from "../../../src/simulation/schedules";
import { DEFAULT_TOWN_CONFIG } from "../../../src/world/config";
import { generateTown } from "../../../src/world/generation";

const town = generateTown({
  config: { ...DEFAULT_TOWN_CONFIG, stylePreset: "northern-song-bianjing" as const, seed: "little-town-001" },
});
const world = initializeTownSimulation(town, { targetResidents: 100 }).world;
const locations = buildLocationIndex(town);
const residentsById = new Map(world.residents.map((r) => [r.id, r] as const));
const workplacesById = new Map(world.workplaces.map((w) => [w.id, w] as const));
const WORK_ACTIVITIES = new Set<ActivityType>(["working", "selling", "crafting", "transporting_goods"]);

describe("日程生成器", () => {
  it("每个日程无缝覆盖 0-1440 且无重叠", () => {
    expect(world.schedules.length, "每名居民一份日程").toBe(world.residents.length);
    for (const schedule of world.schedules) {
      const entries = schedule.entries;
      expect(entries.length, `日程 ${schedule.id} 的时段数`).toBeGreaterThanOrEqual(5);
      expect(entries[0].startMinute, `日程 ${schedule.id} 应从 00:00 开始`).toBe(0);
      expect(entries[entries.length - 1].endMinute, `日程 ${schedule.id} 应覆盖到 24:00`).toBe(1440);
      for (let index = 1; index < entries.length; index++) {
        expect(entries[index].startMinute, `日程 ${schedule.id} 第 ${index} 段与前段之间不应有缝`).toBe(
          entries[index - 1].endMinute
        );
      }
    }
  });

  it("日程里的地点都存在，睡眠地点是自家", () => {
    for (const schedule of world.schedules) {
      const resident = residentsById.get(schedule.residentId);
      expect(resident, `日程 ${schedule.id} 应属于真实居民`).toBeDefined();
      for (const entry of schedule.entries) {
        expect(locations.byId.has(entry.locationId), `时段 ${entry.id} 指向未知地点 ${entry.locationId}`).toBe(true);
      }
      const sleeping = schedule.entries.find((entry) => entry.activity === "sleeping");
      expect(sleeping, `居民 ${resident!.id} 应有睡眠时段`).toBeDefined();
      expect(sleeping!.locationId, "睡眠应发生在自家").toBe(resident!.homeBuildingId);
    }
  });

  it("时段边界是合法的整数分钟", () => {
    for (const schedule of world.schedules) {
      const entryIds = new Set<string>();
      for (const entry of schedule.entries) {
        expect(Number.isInteger(entry.startMinute), `${entry.id} 起点应为整数`).toBe(true);
        expect(Number.isInteger(entry.endMinute), `${entry.id} 终点应为整数`).toBe(true);
        expect(entry.startMinute, `${entry.id} 不应早于 00:00`).toBeGreaterThanOrEqual(0);
        expect(entry.endMinute, `${entry.id} 不应晚于 24:00`).toBeLessThanOrEqual(1440);
        expect(entry.endMinute, `${entry.id} 必须是正长度时段`).toBeGreaterThan(entry.startMinute);
        expect(entry.endMinute - entry.startMinute, `${entry.id} 时长不应短于 20 分钟`).toBeGreaterThanOrEqual(20);
        expect(entryIds.has(entry.id), `${entry.id} 时段 id 重复`).toBe(false);
        entryIds.add(entry.id);
      }
    }
  });

  it("工作时段落在本人的工作地点", () => {
    for (const schedule of world.schedules) {
      const resident = residentsById.get(schedule.residentId)!;
      const workEntries = schedule.entries.filter((entry) => WORK_ACTIVITIES.has(entry.activity));
      if (!resident.workplaceId) {
        expect(workEntries.length, `无岗居民 ${resident.id} 不应出现工作时段`).toBe(0);
        continue;
      }
      const workplace = workplacesById.get(resident.workplaceId);
      expect(workplace, `居民 ${resident.id} 的工作地点必须存在`).toBeDefined();
      expect(workEntries.length, `在业居民 ${resident.id} 应有工作时段`).toBeGreaterThan(0);
      for (const entry of workEntries) {
        expect(entry.locationId, `工作时段 ${entry.id} 应在本人的工作地点`).toBe(workplace!.locationId);
      }
    }
  });

  it("同 seed 生成同一批日程，换 seed 会换掉日程", () => {
    const input = { seed: world.seed, residents: world.residents, locations, workplaces: world.workplaces };
    // The world also runs household outings over the generated schedules; mirror
    // the whole pipeline so the comparison stays about determinism, not stages.
    const pipeline = (seed: string) => {
      const schedules = generateSchedules({ ...input, seed });
      applyFamilyOutings({ seed, households: world.households, locations, schedules });
      return schedules;
    };
    const again = pipeline(world.seed);
    expect(again.map(scheduleSignature), "同 seed 日程签名应完全一致").toEqual(
      world.schedules.map(scheduleSignature)
    );
    const other = pipeline(`${world.seed}:other`);
    expect(other.map(scheduleSignature), "换 seed 应换掉日程").not.toEqual(world.schedules.map(scheduleSignature));
  });

  it("日程与居民一一对应且签名稳定", () => {
    expect(new Set(world.schedules.map((s) => s.residentId)).size, "一名居民只有一份日程").toBe(
      world.schedules.length
    );
    for (const schedule of world.schedules) {
      expect(schedule.id, "日程 id 由居民 id 派生").toBe(`schedule-${schedule.residentId}`);
      const clone = JSON.parse(JSON.stringify(schedule)) as typeof schedule;
      expect(scheduleSignature(clone), `日程 ${schedule.id} 的签名应可复现`).toBe(scheduleSignature(schedule));
    }
  });

  it("同一模板的居民日程被抖动区分开", () => {
    const childIds = new Set(world.residents.filter((r) => r.lifeStage === "child").map((r) => r.id));
    const signatures = new Set(
      world.schedules.filter((s) => childIds.has(s.residentId)).map((s) => scheduleSignature(s))
    );
    expect(childIds.size, "城内应有孩童").toBeGreaterThan(1);
    expect(signatures.size, "同模板的孩童日程不应完全一致").toBeGreaterThan(1);
  });

  it("entryAt 与 nextEntry 在日界处正确回绕", () => {
    const schedule = world.schedules[0];
    const first = schedule.entries[0];
    const last = schedule.entries[schedule.entries.length - 1];
    expect(entryAt(schedule, 0).id, "00:00 属于第一段").toBe(first.id);
    expect(entryAt(schedule, 1439).id, "23:59 属于最后一段").toBe(last.id);
    expect(entryAt(schedule, -1).id, "负分钟回绕到当天最后一刻").toBe(last.id);
    expect(nextEntry(schedule, 1439).id, "最后一刻的下一段是次日第一段").toBe(first.id);
    expect(nextEntry(schedule, first.startMinute).id, "第一段的下一段是第二段").toBe(schedule.entries[1].id);
  });
});
