import { describe, expect, it } from "vitest";
import { CityEventManager } from "../../../src/simulation/events/event-manager";
import { EventRegistry } from "../../../src/simulation/events/event-registry";
import type { CityEventDefinition } from "../../../src/simulation/events/event-types";
import type { WeatherSnapshot } from "../../../src/simulation/weather/weather-types";

const RAIN: WeatherSnapshot = {
  type: "heavy-rain",
  intensity: 0.95,
  temperature: 10,
  windStrength: 4,
  startedAt: 0,
  label: "大雨",
  season: "spring",
};
const CLEAR: WeatherSnapshot = {
  type: "clear",
  intensity: 0,
  temperature: 16,
  windStrength: 1,
  startedAt: 0,
  label: "晴",
  season: "spring",
};

function definition(overrides: Partial<CityEventDefinition> = {}): CityEventDefinition {
  return {
    id: "lantern",
    category: "festival",
    name: "元宵灯会",
    durationMinutes: 120,
    preparationMinutes: 60,
    announcementMinutes: 30,
    venue: { kind: "street", venueIds: ["street-main"], capacity: 200 },
    weatherPolicy: "postpone",
    ...overrides,
  };
}

function manager(options: { weather?: (minute: number) => WeatherSnapshot | null; pool?: string[]; capacity?: number } = {}) {
  const registry = new EventRegistry([definition()]);
  return new CityEventManager({
    seed: "little-town-001",
    registry,
    weather: options.weather ?? (() => CLEAR),
    venuesByKind: () => options.pool ?? [],
    venueCapacity: () => options.capacity,
  });
}

describe("事件注册表", () => {
  it("拒绝重复 id、非正时长与非正容量", () => {
    const registry = new EventRegistry([definition()]);
    expect(registry.size).toBe(1);
    expect(registry.get("lantern")?.name).toBe("元宵灯会");
    expect(() => registry.define(definition())).toThrow(/already registered/);
    expect(() => new EventRegistry([definition({ id: "zero", durationMinutes: 0 })])).toThrow(/positive duration/);
    expect(() =>
      new EventRegistry([definition({ id: "tiny", venue: { kind: "street", venueIds: ["s"], capacity: 0 } })]),
    ).toThrow(/positive capacity/);
  });
});

describe("事件生命周期", () => {
  it("按提前量走完 scheduled → preparing → announced → active → peak → winding-down → completed → archived", () => {
    const events = manager();
    const booked = events.schedule("lantern", 600);
    if (!("event" in booked)) throw new Error("expected a booking");
    const id = booked.event.id;
    expect(booked.event.scheduledEnd).toBe(720);

    events.tick(539);
    expect(events.get(id)?.status).toBe("scheduled");
    events.tick(540);
    expect(events.get(id)?.status).toBe("preparing");
    events.tick(570);
    expect(events.get(id)?.status).toBe("announced");
    events.tick(600);
    expect(events.get(id)?.status).toBe("active");
    expect(events.get(id)?.actualStart).toBe(600);
    events.tick(672);
    expect(events.get(id)?.status).toBe("peak");
    events.tick(696);
    expect(events.get(id)?.status).toBe("winding-down");
    events.tick(720);
    expect(events.get(id)?.status).toBe("completed");
    expect(events.historyEntries()).toHaveLength(1);
    expect(events.historyEntries()[0]).toMatchObject({ eventId: id, status: "completed", actualStart: 600 });
    // Archiving is one transition, never a second history row.
    events.tick(960);
    expect(events.get(id)?.status).toBe("archived");
    events.tick(1_200);
    expect(events.historyEntries()).toHaveLength(1);
  });

  it("同一分钟重复推进不会写第二条历史", () => {
    const events = manager();
    const booked = events.schedule("lantern", 600);
    if (!("event" in booked)) throw new Error("expected a booking");
    for (let minute = 600; minute <= 720; minute++) events.tick(minute);
    events.tick(720);
    events.tick(720);
    expect(events.historyEntries()).toHaveLength(1);
  });

  it("暂停时冻结状态，恢复后回到暂停前的阶段", () => {
    const events = manager();
    const booked = events.schedule("lantern", 600);
    if (!("event" in booked)) throw new Error("expected a booking");
    const id = booked.event.id;
    events.tick(610);
    expect(events.pause(id)).toBe(true);
    expect(events.get(id)?.status).toBe("paused");
    events.tick(690);
    expect(events.get(id)?.status).toBe("paused");
    expect(events.resume(id)).toBe(true);
    expect(events.get(id)?.status).toBe("active");
    // Catching up skips straight to the phase the minute implies.
    events.tick(691);
    expect(events.get(id)?.status).toBe("peak");
    events.tick(720);
    expect(events.get(id)?.status).toBe("completed");
    expect(events.pause(id)).toBe(false);
  });

  it("取消立刻释放场地并留下一条取消记录", () => {
    const events = manager();
    const first = events.schedule("lantern", 600);
    if (!("event" in first)) throw new Error("expected a booking");
    expect(events.schedule("lantern", 700)).toEqual({ rejected: "venue-conflict" });
    expect(events.cancel(first.event.id, "雨太大")).toBe(true);
    expect(events.get(first.event.id)?.status).toBe("cancelled");
    const history = events.historyEntries();
    expect(history[history.length - 1]).toMatchObject({ status: "cancelled", reason: "雨太大" });
    const second = events.schedule("lantern", 700);
    expect("event" in second).toBe(true);
  });

  it("提前结束记为完成，计划结束时间保持不变", () => {
    const events = manager();
    const booked = events.schedule("lantern", 600);
    if (!("event" in booked)) throw new Error("expected a booking");
    events.tick(620);
    expect(events.endEarly(booked.event.id, 630)).toBe(true);
    expect(events.get(booked.event.id)?.status).toBe("completed");
    expect(events.get(booked.event.id)?.scheduledEnd).toBe(720);
    expect(events.historyEntries()[0]).toMatchObject({ status: "completed", actualEnd: 630 });
  });
});

describe("场地与天气", () => {
  it("按种类从城市池里取第一个空闲场地", () => {
    const events = manager({ pool: ["street-main", "street-north"] });
    const registry = new EventRegistry([
      definition({ id: "pooled", venue: { kind: "street", venueIds: [], capacity: 200 } }),
    ]);
    const pooled = new CityEventManager({
      seed: "little-town-001",
      registry,
      weather: () => CLEAR,
      venuesByKind: () => ["street-main", "street-north"],
    });
    const first = pooled.schedule("pooled", 600);
    if (!("event" in first)) throw new Error("expected a booking");
    expect(first.event.venueId).toBe("street-main");
    const second = pooled.schedule("pooled", 700);
    if (!("event" in second)) throw new Error("expected a second booking");
    expect(second.event.venueId).toBe("street-north");
    expect(events.registry.size).toBe(1);
  });

  it("场地太小就拒绝，而不是把人群塞进去", () => {
    const events = manager({ capacity: 80 });
    expect(events.schedule("lantern", 600)).toEqual({ rejected: "venue-too-small" });
  });

  it("大雨把 postpone 活动整段推迟，天晴后才开门", () => {
    let sky: WeatherSnapshot = RAIN;
    const events = manager({ weather: () => sky });
    const booked = events.schedule("lantern", 600);
    if (!("event" in booked)) throw new Error("expected a booking");
    const id = booked.event.id;
    events.tick(600);
    const postponed = events.get(id);
    expect(postponed?.status).toBe("postponed");
    expect(postponed?.scheduledStart).toBe(720);
    expect(postponed?.scheduledEnd).toBe(840);
    expect(postponed?.reason).toContain("大雨");
    sky = CLEAR;
    events.tick(720);
    expect(events.get(id)?.status).toBe("active");
    expect(events.get(id)?.postponeCount).toBe(1);
  });

  it("推迟窗口不会在原公告提前量内立刻再次推迟", () => {
    const registry = new EventRegistry([definition({ announcementMinutes: 240, preparationMinutes: 0 })]);
    const events = new CityEventManager({ seed: "little-town-001", registry, weather: () => RAIN });
    const booked = events.schedule("lantern", 600);
    if (!("event" in booked)) throw new Error("expected a booking");
    const id = booked.event.id;
    events.tick(600);
    expect(events.get(id)?.status).toBe("postponed");
    expect(events.get(id)?.postponeCount).toBe(1);
    events.tick(601);
    expect(events.get(id)?.status).toBe("postponed");
    expect(events.get(id)?.postponeCount).toBe(1);
    events.tick(720);
    expect(events.get(id)?.postponeCount).toBe(2);
  });

  it("cancel 策略在坏天气下直接取消，并写进历史", () => {
    const registry = new EventRegistry([definition({ weatherPolicy: "cancel" })]);
    const events = new CityEventManager({ seed: "s", registry, weather: () => RAIN });
    const booked = events.schedule("lantern", 600);
    if (!("event" in booked)) throw new Error("expected a booking");
    events.tick(600);
    expect(events.get(booked.event.id)?.status).toBe("cancelled");
    expect(events.historyEntries()[0]?.reason).toContain("大雨");
  });

  it("连续三次坏天气就取消，不会无限推迟", () => {
    const events = manager({ weather: () => RAIN });
    const booked = events.schedule("lantern", 600);
    if (!("event" in booked)) throw new Error("expected a booking");
    const id = booked.event.id;
    events.tick(600);
    events.tick(720);
    events.tick(840);
    expect(events.get(id)?.status).toBe("cancelled");
    expect(events.get(id)?.postponeCount).toBe(2);
  });
});

describe("事件快照", () => {
  it("给出各状态计数、下一个窗口与场地占用", () => {
    const events = manager({ pool: ["street-main", "street-north"] });
    const registry = new EventRegistry([
      definition({ id: "a", name: "甲", venue: { kind: "street", venueIds: [], capacity: 200 } }),
      definition({ id: "b", name: "乙", venue: { kind: "street", venueIds: [], capacity: 200 } }),
    ]);
    const pooled = new CityEventManager({
      seed: "little-town-001",
      registry,
      weather: () => CLEAR,
      venuesByKind: () => ["street-main", "street-north"],
    });
    pooled.schedule("a", 600);
    pooled.schedule("b", 620);
    pooled.tick(541);
    const snapshot = pooled.eventSnapshot(541);
    expect(snapshot.total).toBe(2);
    expect(snapshot.liveCount).toBe(2);
    expect(snapshot.counts.preparing).toBe(1);
    expect(snapshot.next?.name).toBe("甲");
    expect(snapshot.reservations.map((row) => row.venueId)).toEqual(["street-main", "street-north"]);
    expect(snapshot.live[0]?.start).toBeLessThanOrEqual(snapshot.live[1]?.start ?? Infinity);
    expect(pooled.historyEntries()).toEqual([]);
    expect(events.registry.size).toBe(1);
  });
});

describe("到场人数", () => {
  it("快照与历史报告的是现场人数，不是计划名额", () => {
    let present = 0;
    const events = new CityEventManager({
      seed: "little-town-001",
      registry: new EventRegistry([definition()]),
      weather: () => CLEAR,
      venuesByKind: () => ["street-main"],
      attendance: () => present,
    });
    events.schedule("lantern", 600);
    events.tick(600);
    present = 7;
    const opening = events.eventSnapshot(600);
    expect(opening.live[0]?.status).toBe("active");
    expect(opening.live[0]?.participants).toBe(7);
    expect(opening.live[0]?.capacity).toBe(200);

    present = 42;
    events.tick(720);
    expect(events.historyEntries()[0]?.participants).toBe(42);
  });
});
