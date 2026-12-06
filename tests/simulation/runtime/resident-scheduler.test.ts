import { describe, expect, it } from "vitest";
import { MINUTES_PER_DAY } from "../../../src/simulation/clock";
import { initializeTownSimulation } from "../../../src/simulation/initialize-town-simulation";
import { navigationRequestFor, resolveActivity, ResidentScheduler } from "../../../src/simulation/runtime";
import { DEFAULT_TOWN_CONFIG } from "../../../src/world/config";
import { generateTown } from "../../../src/world/generation";

const town = generateTown({
  config: { ...DEFAULT_TOWN_CONFIG, stylePreset: "northern-song-bianjing" as const, seed: "little-town-001" },
});
const world = initializeTownSimulation(town, { targetResidents: 100 }).world;
const scheduler = new ResidentScheduler(world.residents, world.schedules);

const findCrossLocationBoundary = () => {
  for (const resident of world.residents) {
    const schedule = scheduler.scheduleOf(resident.id);
    if (!schedule) continue;
    const index = schedule.entries.findIndex(
      (entry, position) => position > 0 && entry.locationId !== schedule.entries[position - 1].locationId
    );
    if (index > 0) return { resident, schedule, index };
  }
  return undefined;
};

describe("居民调度索引", () => {
  it("边界索引与日程边界互为逆运算", () => {
    const sample = world.schedules.find((schedule) => schedule.entries.length > 3);
    expect(sample, "应存在至少四段的日程").toBeDefined();
    const minute = sample!.entries[2].startMinute;
    const ids = scheduler.residentIdsAtBoundary(minute);
    const expected = world.schedules
      .filter((schedule) => schedule.entries.some((entry) => entry.startMinute === minute))
      .map((schedule) => schedule.residentId);
    expect(expected.length, "该分钟应有居民开工").toBeGreaterThan(0);
    expect(new Set(ids), "边界索引应等于所有在该分钟开工的居民").toEqual(new Set(expected));
    expect(new Set(ids).size, "同一分钟不应重复返回同一居民").toBe(ids.length);
    for (const id of ids) {
      const schedule = scheduler.scheduleOf(id);
      expect(schedule, `边界索引里的 ${id} 应有日程`).toBeDefined();
      expect(schedule!.entries.some((entry) => entry.startMinute === minute), `${id} 不应被错误索引`).toBe(true);
    }
    expect(scheduler.residentIdsAtBoundary(-1), "不存在的边界返回空表").toEqual([]);
  });

  it("stateAt 与 resolveActivity 结果一致", () => {
    for (const totalMinutes of [0, 360, 480, 720, 1020, 1439]) {
      for (const resident of world.residents.slice(0, 20)) {
        const schedule = scheduler.scheduleOf(resident.id);
        expect(schedule, `居民 ${resident.id} 应有日程`).toBeDefined();
        const expected = resolveActivity(resident, schedule!, totalMinutes).state;
        expect(
          scheduler.stateAt(resident, totalMinutes),
          `居民 ${resident.id} 在第 ${totalMinutes} 分钟的状态应可复现`
        ).toEqual(expected);
      }
    }
  });

  it("eventsBetween 使用左开右闭区间并按时间排序", () => {
    const from = 360;
    const to = 420;
    const events = scheduler.eventsBetween(from, to);
    expect(events.length, "一小时窗口内应有开工事件").toBeGreaterThan(0);
    for (const event of events) {
      expect(event.totalMinutes, "事件应严格晚于窗口起点").toBeGreaterThan(from);
      expect(event.totalMinutes, "事件不应越过窗口终点").toBeLessThanOrEqual(to);
      expect(event.minuteOfDay, "分钟数应对 1440 取模").toBe(event.totalMinutes % MINUTES_PER_DAY);
      expect(event.entryId.startsWith(event.residentId), "事件 id 应带居民前缀").toBe(true);
    }
    for (let index = 1; index < events.length; index++) {
      expect(events[index - 1].totalMinutes <= events[index].totalMinutes, "事件应按时间升序").toBe(true);
    }
    expect(scheduler.eventsBetween(from, from), "空窗口没有事件").toEqual([]);
    expect(scheduler.eventsBetween(to, from), "倒置窗口没有事件").toEqual([]);
  });

  it("跨天事件总数与时段数一致且回绕整天", () => {
    const totalEntries = world.schedules.reduce((sum, schedule) => sum + schedule.entries.length, 0);
    const dayEvents = scheduler.eventsBetween(0, MINUTES_PER_DAY);
    expect(dayEvents.length, "第一天的事件数应覆盖全部时段边界，含 24:00 回绕").toBe(totalEntries);
    const entryIds = new Set(world.schedules.flatMap((schedule) => schedule.entries.map((entry) => entry.id)));
    for (const event of dayEvents) {
      expect(entryIds.has(event.entryId), `事件 ${event.entryId} 应指向真实时段`).toBe(true);
    }
    const nextDay = scheduler.eventsBetween(MINUTES_PER_DAY, MINUTES_PER_DAY * 2);
    expect(nextDay.length, "第二天的事件数与第一天一致").toBe(totalEntries);
    expect(nextDay[0].totalMinutes, "第二天最早的事件在 24:00 之后").toBeGreaterThan(MINUTES_PER_DAY);
  });

  it("换地点时进入待寻路状态", () => {
    const picked = findCrossLocationBoundary();
    expect(picked, "城内应存在跨地点的日程边界").toBeDefined();
    const { resident, schedule, index } = picked!;
    const entry = schedule.entries[index];
    const previous = schedule.entries[index - 1];
    const resolved = resolveActivity(resident, schedule, entry.startMinute);
    expect(resolved.state.currentActivity, "状态应落在新活动上").toBe(entry.activity);
    expect(resolved.state.activeScheduleEntryId, "激活时段应指向新时段").toBe(entry.id);
    expect(resolved.state.destinationLocationId, "目的地应是新时段的地点").toBe(entry.locationId);
    expect(resolved.state.currentLocationId, "换地点时人还停在上一处").toBe(previous.locationId);
    expect(resolved.state.travelState, "换地点需要寻路").toBe("pending-navigation");
    expect(resolved.state.nextActivity, "下一活动应取自下一时段").toBe(resolved.next.activity);
    expect(resolved.state.nextActivityTime, "下一活动时间应是下一时段的起点").toBe(resolved.next.startMinute);
  });

  it("同地点切换无需寻路，午夜在家为 not-required", () => {
    for (const resident of world.residents.slice(0, 25)) {
      const schedule = scheduler.scheduleOf(resident.id)!;
      const resolved = resolveActivity(resident, schedule, MINUTES_PER_DAY);
      expect(resolved.entry.activity, "午夜时段应是睡眠").toBe("sleeping");
      expect(resolved.previous.locationId, "午夜之前一段也应在家").toBe(resident.homeBuildingId);
      expect(resolved.state.currentLocationId, "在家时当前地点就是家").toBe(resident.homeBuildingId);
      expect(resolved.state.travelState, "在家睡眠不需要寻路").toBe("not-required");
    }
  });

  it("只有待寻路状态才产生导航请求", () => {
    const picked = findCrossLocationBoundary()!;
    const { resident, schedule, index } = picked;
    const entry = schedule.entries[index];
    const previous = schedule.entries[index - 1];
    const request = navigationRequestFor(resolveActivity(resident, schedule, entry.startMinute).state, entry.startMinute);
    expect(request, "待寻路状态应产生导航请求").not.toBeNull();
    expect(request!.residentId).toBe(resident.id);
    expect(request!.fromLocationId).toBe(previous.locationId);
    expect(request!.toLocationId).toBe(entry.locationId);
    expect(request!.requestedAt).toBe(entry.startMinute);

    const atHome = resolveActivity(world.residents[0], scheduler.scheduleOf(world.residents[0].id)!, MINUTES_PER_DAY);
    expect(navigationRequestFor(atHome.state, MINUTES_PER_DAY), "已在家时不产生导航请求").toBeNull();
    expect(navigationRequestFor({ ...atHome.state, travelState: "arrived" }, MINUTES_PER_DAY), "已到达时不产生请求").toBeNull();
  });

  it("没有日程的居民不会被索引或推算状态", () => {
    const first = world.residents[0];
    expect(scheduler.scheduleOf(first.id)?.residentId, "按居民 id 取回日程").toBe(first.id);
    expect(scheduler.scheduleOf("res-9999"), "未知居民没有日程").toBeUndefined();

    const orphan = new ResidentScheduler([first], world.schedules.filter((schedule) => schedule.residentId !== first.id));
    expect(orphan.scheduleOf(first.id), "没有日程就取不到日程").toBeUndefined();
    expect(orphan.stateAt(first, 360), "没有日程就推不出状态").toBeUndefined();
    expect(orphan.residentIdsAtBoundary(360), "没有日程不会被边界索引收录").not.toContain(first.id);
  });
});
