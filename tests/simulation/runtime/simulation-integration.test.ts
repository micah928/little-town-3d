import { describe, expect, it } from "vitest";
import type { ActivityType } from "../../../src/simulation/schedules";
import { initializeTownSimulation } from "../../../src/simulation/initialize-town-simulation";
import { DEFAULT_TOWN_CONFIG } from "../../../src/world/config";
import { generateTown } from "../../../src/world/generation";

const TARGET = 100;
const town = generateTown({
  config: { ...DEFAULT_TOWN_CONFIG, stylePreset: "northern-song-bianjing" as const, seed: "little-town-001" },
});
const createSim = () => initializeTownSimulation(town, { targetResidents: TARGET });
const createSimAtDawn = () => initializeTownSimulation(town, { targetResidents: TARGET, startMinuteOfDay: 6 * 60 });
const WORKING_ACTIVITIES: ActivityType[] = ["working", "crafting", "selling", "transporting_goods"];

describe("整城模拟集成", () => {
  it("初始化得到一座可运行的小镇", () => {
    const { world, engine } = createSim();
    expect(world.townId, "模拟世界应记录所属城镇").toBe(town.id);
    expect(world.seed.length, "模拟世界应带随机种子").toBeGreaterThan(0);
    expect(world.residents.length, "居民规模应接近目标人口").toBeGreaterThanOrEqual(80);
    expect(world.residents.length, "居民规模不应远超目标人口").toBeLessThanOrEqual(120);
    expect(world.households.length, "城内应有家庭").toBeGreaterThan(0);
    expect(world.businesses.length, "城内应有营业主体").toBeGreaterThan(0);
    expect(world.workplaces.length, "城内应有工作点").toBeGreaterThan(0);
    expect(world.schedules.length, "每名居民一份日程").toBe(world.residents.length);
    expect(world.capacityReport.householdCount, "住宅统计应等于家庭数").toBe(world.households.length);
    expect(world.capacityReport.targetResidents).toBe(TARGET);
    expect(world.capacityReport.generatedResidents, "报告应记录实际居民数").toBe(world.residents.length);
    expect(world.scheduleIssues, "整城日程不应有问题").toEqual([]);
    expect(engine.time.minuteOfDay, "默认 10:00 起步").toBe(600);
    expect(engine.paused, "初始化后时钟应运行").toBe(false);
    for (const resident of world.residents) {
      expect(engine.stateOf(resident.id), `居民 ${resident.id} 应初始化运行态`).toBeDefined();
    }
  });

  it("推进四小时后活动与目的地都发生变化", () => {
    const { world, engine } = createSim();
    const before = engine.snapshot();
    const beforeActivity = new Map(world.residents.map((r) => [r.id, engine.stateOf(r.id)!.currentActivity] as const));
    const beforeDestination = new Map(
      world.residents.map((r) => [r.id, engine.stateOf(r.id)!.destinationLocationId] as const)
    );
    const advanced = engine.fastForward(240);
    expect(advanced, "快进应推进 240 分钟").toBe(240);
    const after = engine.snapshot();
    expect(after.time.minuteOfDay, "10:00 + 240 分钟应是 14:00").toBe(840);
    expect(after.workingResidents, "午后在岗人数与上午不同").not.toBe(before.workingResidents);
    expect(after.activityCounts, "午后活动分布与上午不同").not.toEqual(before.activityCounts);
    const changed = world.residents.filter((r) => beforeActivity.get(r.id) !== engine.stateOf(r.id)!.currentActivity);
    expect(changed.length, "四小时后应有大量居民换了活动").toBeGreaterThan(20);
    const moved = world.residents.filter(
      (r) => beforeDestination.get(r.id) !== engine.stateOf(r.id)!.destinationLocationId
    );
    expect(moved.length, "四小时后应有居民换了目的地").toBeGreaterThan(0);
  });

  it("分块推进与一次性快进得到相同终态", () => {
    const fast = createSim();
    const chunked = createSim();
    fast.engine.fastForward(180);
    for (let index = 0; index < 18; index++) {
      chunked.engine.advanceRealMs(10000);
    }
    expect(chunked.engine.time.totalMinutes, "十八个十分钟推进应等于一次快进三小时").toBe(
      fast.engine.time.totalMinutes
    );
    const fastSnapshot = fast.engine.snapshot();
    const chunkedSnapshot = chunked.engine.snapshot();
    expect(chunkedSnapshot.activityCounts, "两种推进方式的活动分布应一致").toEqual(fastSnapshot.activityCounts);
    expect(chunkedSnapshot.workingResidents).toBe(fastSnapshot.workingResidents);
    expect(chunkedSnapshot.pendingTravelResidents).toBe(fastSnapshot.pendingTravelResidents);
    for (const resident of fast.world.residents) {
      const fastState = fast.engine.stateOf(resident.id)!;
      const chunkedState = chunked.engine.stateOf(resident.id)!;
      expect(chunkedState.currentActivity, `居民 ${resident.id} 的活动应一致`).toBe(fastState.currentActivity);
      expect(chunkedState.destinationLocationId, `居民 ${resident.id} 的目的地应一致`).toBe(
        fastState.destinationLocationId
      );
      expect(chunkedState.travelState, `居民 ${resident.id} 的出行状态应一致`).toBe(fastState.travelState);
    }
  });

  it("营业状态随时间在 closed/open 之间切换", () => {
    const { engine } = createSimAtDawn();
    const start = engine.time.minuteOfDay;
    const businesses = engine.businessSnapshots();
    expect(businesses.length, "应有可查询的商家").toBeGreaterThan(0);
    const target = businesses.find((business) => business.openMinute > start + 30);
    expect(target, "应存在清晨既未开门也不在待开张窗口内的商家").toBeDefined();
    expect(target!.status, "开门前状态为未开门").toBe("closed");
    expect(target!.statusLabel, "未开门文案").toBe("未开门");
    expect(target!.openMinute, "开门时间应晚于当前时刻").toBeGreaterThan(start);
    engine.fastForward(target!.openMinute - start);
    const opened = engine.businessSnapshots().find((business) => business.id === target!.id);
    expect(opened!.status, "到达开门时刻应为营业中").toBe("open");
    expect(opened!.statusLabel, "营业中文案").toBe("营业中");
    engine.fastForward(target!.closeMinute - target!.openMinute);
    const closed = engine.businessSnapshots().find((business) => business.id === target!.id);
    expect(closed!.status, "到达打烊时刻应为未开门").toBe("closed");
  });

  it("暂停时时间与状态冻结，恢复后继续推进", () => {
    const { engine } = createSim();
    engine.pause();
    const frozenMinutes = engine.time.totalMinutes;
    const frozenCounts = engine.snapshot().activityCounts;
    expect(engine.paused, "暂停后时钟应处于暂停").toBe(true);
    expect(engine.advanceRealMs(60000), "暂停时不产生模拟分钟").toBe(0);
    expect(engine.time.totalMinutes, "暂停时时间冻结").toBe(frozenMinutes);
    expect(engine.snapshot().activityCounts, "暂停时活动分布不变").toEqual(frozenCounts);
    engine.resume();
    expect(engine.paused, "恢复后时钟继续运行").toBe(false);
    expect(engine.advanceRealMs(1000), "恢复后一秒真实时间推进一分钟模拟").toBe(1);
    expect(engine.time.totalMinutes, "恢复后时间前进一分钟").toBe(frozenMinutes + 1);
  });

  it("快照统计与居民列表自洽", () => {
    const { world, engine } = createSim();
    engine.fastForward(300);
    const snapshot = engine.snapshot();
    const countsTotal = Object.values(snapshot.activityCounts).reduce((sum, count) => sum + count, 0);
    expect(countsTotal, "活动统计应覆盖全部居民").toBe(snapshot.population);
    expect(snapshot.population, "人口应等于居民数").toBe(world.residents.length);
    expect(snapshot.households, "家庭数应等于家庭列表长度").toBe(world.households.length);
    expect(snapshot.employed, "在业人数应与就业统计一致").toBe(world.employment.employed);
    const workingFromCounts = WORKING_ACTIVITIES.reduce((sum, activity) => sum + snapshot.activityCounts[activity], 0);
    expect(snapshot.workingResidents, "在岗人数应等于工作类活动之和").toBe(workingFromCounts);
    const rows = engine.residentRows();
    // Since Phase 4 the walker's real position folds back into the runtime state,
    // so the reconciled row — not the raw schedule state — is the public truth.
    const pendingFromStates = rows.filter((row) => row.travelState === "pending-navigation").length;
    expect(snapshot.pendingTravelResidents, "待寻路人数应等于居民状态统计").toBe(pendingFromStates);
    expect(rows, "居民列表应覆盖全部居民").toHaveLength(snapshot.population);
    const names = rows.map((row) => row.name);
    expect(names, "居民列表应按姓名排序").toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(
      rows.every((row) => row.activityLabel.length > 0 && row.householdName.length > 0),
      "每行都应有活动与家庭标签"
    ).toBe(true);
    expect(snapshot.businessStats.length, "商业快照应覆盖全部商家").toBe(world.businesses.length);
  });

  it("导航请求与建筑统计反映真实状态", () => {
    const { world, engine } = createSim();
    const requests = engine.navigationRequests();
    expect(requests.length, "清晨应有居民等待上路").toBeGreaterThan(0);
    for (const request of requests) {
      const state = engine.stateOf(request.residentId);
      expect(state, "导航请求应指向有状态的居民").toBeDefined();
      expect(state!.travelState, "发请求的居民应处于待寻路").toBe("pending-navigation");
      expect(request.fromLocationId, "出发点应是当前所在地").toBe(state!.currentLocationId);
      expect(request.toLocationId, "目标应是日程目的地").toBe(state!.destinationLocationId);
      expect(request.fromLocationId, "起点终点不应相同").not.toBe(request.toLocationId);
      expect(request.requestedAt, "请求时间应是当前模拟分钟").toBe(engine.time.totalMinutes);
    }
    expect(
      requests.map((request) => request.residentId),
      "导航请求应按居民 id 排序"
    ).toEqual([...requests.map((request) => request.residentId)].sort((a, b) => a.localeCompare(b)));

    const household = world.households[0];
    const stats = engine.buildingStatsFor(household.homeBuildingId);
    expect(stats.buildingId, "建筑统计应回指请求的建筑").toBe(household.homeBuildingId);
    expect(stats.occupied, "住人的宅子应标记为占用").toBe(true);
    expect(stats.plannedPeople, "住宅统计不应少于家庭人数").toBeGreaterThanOrEqual(household.householdSize);
    expect(engine.buildingStatsFor("building-nowhere").occupied, "未知建筑未被占用").toBe(false);
  });

  it("快照可 JSON 序列化且不含非有限数值", () => {
    const { world, engine } = createSim();
    engine.fastForward(120);
    const selectedId = world.residents[0].id;
    const payload = {
      snapshot: engine.snapshot(selectedId),
      rows: engine.residentRows(),
      businesses: engine.businessSnapshots(),
      building: engine.buildingStatsFor(world.households[0].homeBuildingId),
    };
    const text = JSON.stringify(payload);
    expect(text.length, "序列化结果应有实际内容").toBeGreaterThan(1000);
    expect(text.includes("NaN"), "序列化结果不应含 NaN").toBe(false);
    expect(text.includes("Infinity"), "序列化结果不应含 Infinity").toBe(false);
    const nonFinite: string[] = [];
    const walk = (value: unknown, path: string): void => {
      if (typeof value === "number") {
        if (!Number.isFinite(value)) nonFinite.push(path);
        return;
      }
      if (Array.isArray(value)) {
        value.forEach((item, index) => walk(item, `${path}[${index}]`));
        return;
      }
      if (value && typeof value === "object") {
        for (const [key, item] of Object.entries(value)) walk(item, `${path}.${key}`);
      }
    };
    walk(payload, "payload");
    expect(nonFinite, "快照里的数字都应有限").toEqual([]);

    const restored = JSON.parse(text) as typeof payload;
    expect(restored.snapshot.population, "反序列化后人口不变").toBe(world.residents.length);
    expect(restored.snapshot.selectedResident?.id, "反序列化后仍指回选中居民").toBe(selectedId);
    expect(restored.rows, "居民列表可原样还原").toHaveLength(payload.rows.length);
    expect(restored.businesses.length, "商业快照可原样还原").toBe(payload.businesses.length);
    const activeLines = restored.snapshot.selectedResident?.schedule.filter((line) => line.active) ?? [];
    expect(activeLines, "选中居民的日程应恰有一段处于激活").toHaveLength(1);
    expect(restored.snapshot.selectedResident?.nextActivityClock, "下一活动应有 24 小时制时刻").toMatch(
      /^[0-2]\d:[0-5]\d$/
    );
  });
});
