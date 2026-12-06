import { describe, expect, it } from "vitest";
import { festivalOccurrences } from "../../../src/simulation/calendar/calendar";
import { festivalById } from "../../../src/simulation/calendar/festival-catalog";
import type { FestivalDefinition, FestivalOccurrence } from "../../../src/simulation/calendar/calendar-types";
import { CityEventManager } from "../../../src/simulation/events/event-manager";
import {
  DRAGON_BOAT_PREP_DEFINITION,
  DRAGON_BOAT_PREP_EVENT_ID,
  festivalEventDefinition,
} from "../../../src/simulation/events/festival-events";
import { EventRegistry } from "../../../src/simulation/events/event-registry";
import { FestivalScheduler } from "../../../src/simulation/events/festival-scheduler";
import type { CityEventDefinition, EventVenueKind } from "../../../src/simulation/events/event-types";
import type { WeatherSnapshot } from "../../../src/simulation/weather/weather-types";

const CLEAR: WeatherSnapshot = {
  type: "clear",
  intensity: 0,
  temperature: 16,
  windStrength: 1,
  startedAt: 0,
  label: "晴",
  season: "spring",
};

/** Day 0 is 1101-02-04, so a festival year here is a real Gregorian year. */
const CALENDAR_YEAR = 1101;

function occurrenceOf(definition: FestivalDefinition, year = CALENDAR_YEAR): FestivalOccurrence {
  const [occurrence] = festivalOccurrences([definition], year);
  if (!occurrence) throw new Error(`no occurrence for ${definition.id} in ${year}`);
  return occurrence;
}

function manager(
  venues: Partial<Record<EventVenueKind, readonly string[]>>,
  festivals: readonly FestivalDefinition[] = [],
  extra: readonly CityEventDefinition[] = [],
): CityEventManager {
  return new CityEventManager({
    seed: "festival-test",
    registry: new EventRegistry([...festivals.map(festivalEventDefinition), ...extra]),
    weather: () => CLEAR,
    venuesByKind: (kind) => venues[kind] ?? [],
  });
}

const dragon: FestivalDefinition = {
  id: "dragon-boat",
  name: "端午",
  category: "festival",
  month: 5,
  day: 5,
  startMinuteOfDay: 9 * 60,
  durationMinutes: 120,
  preparationMinutes: 300,
};

const eve: FestivalDefinition = {
  id: "new-years-eve",
  name: "除夕",
  category: "festival",
  month: 12,
  day: 30,
  // 腊月 may be 29 days long; the eve is the last one.
  lastDayOfMonth: true,
  startMinuteOfDay: 18 * 60,
  durationMinutes: 120,
  preparationMinutes: 60,
};

const newYear: FestivalDefinition = {
  id: "new-year",
  name: "元日",
  category: "festival",
  month: 1,
  day: 1,
  startMinuteOfDay: 5 * 60,
  durationMinutes: 120,
  preparationMinutes: 60,
};

describe("节庆排期", () => {
  it("提前一天订场，重复 tick 不重复订，到点开场、结束归档", () => {
    const events = manager({ waterway: ["water-test"] }, [dragon]);
    const scheduler = new FestivalScheduler({ events, festivals: [dragon] });
    const occurrence = occurrenceOf(dragon);
    const lead = occurrence.preparationStartMinute - 1440;

    scheduler.tick(lead - 1);
    expect(scheduler.plan(lead - 1)[0]?.state).toBe("calendar");
    expect(events.all()).toHaveLength(0);

    scheduler.tick(lead);
    const booked = scheduler.plan(lead).find((entry) => entry.festivalId === "dragon-boat");
    expect(booked?.state).toBe("booked");
    expect(booked?.eventId).toBeDefined();
    expect(events.all()).toHaveLength(1);

    scheduler.tick(lead);
    scheduler.tick(lead + 1);
    expect(events.all()).toHaveLength(1);
    expect(scheduler.stats.booked).toBe(1);

    scheduler.tick(occurrence.startMinute - 1);
    expect(events.get(booked!.eventId!)?.status).toBe("announced");
    scheduler.tick(occurrence.startMinute);
    expect(events.get(booked!.eventId!)?.status).toBe("active");
    expect(scheduler.eventSnapshot(occurrence.startMinute).activeCount).toBe(1);

    scheduler.tick(occurrence.endMinute);
    expect(events.get(booked!.eventId!)?.status).toBe("completed");
    expect(events.historyEntries()).toHaveLength(1);

    scheduler.tick(occurrence.endMinute + 600);
    expect(events.get(booked!.eventId!)?.status).toBe("archived");
    expect(events.historyEntries()).toHaveLength(1);
  });

  it("端午开赛前一小时先订包粽，重复 tick 不再订", () => {
    const events = manager({ waterway: ["water-test"] }, [dragon], [DRAGON_BOAT_PREP_DEFINITION]);
    const scheduler = new FestivalScheduler({ events, festivals: [dragon] });
    const occurrence = occurrenceOf(dragon);
    const lead = occurrence.preparationStartMinute - 1440;

    scheduler.tick(lead);
    const prep = () => events.all().filter((event) => event.definitionId === DRAGON_BOAT_PREP_EVENT_ID);
    expect(prep()).toHaveLength(1);
    expect(prep()[0]?.scheduledStart).toBe(occurrence.startMinute - 60);
    expect(prep()[0]?.scheduledEnd).toBe(occurrence.startMinute);

    scheduler.tick(lead + 1);
    expect(prep()).toHaveLength(1);
    expect(scheduler.stats.booked).toBe(2);
  });

  it("包粽窗口被占后，主赛已订也要继续补订包粽", () => {
    const events = manager({ waterway: ["water-test"] }, [dragon], [DRAGON_BOAT_PREP_DEFINITION]);
    const blocker: CityEventDefinition = {
      id: "bank-blocker",
      category: "public",
      name: "河岸占位",
      durationMinutes: 60,
      venue: { kind: "waterway", venueIds: ["water-test"], capacity: 1 },
      weatherPolicy: "ignore",
    };
    events.registry.define(blocker);
    const occurrence = occurrenceOf(dragon);
    const occupied = events.schedule("bank-blocker", occurrence.startMinute - 60);
    if (!("event" in occupied)) throw new Error("blocker should book");
    const scheduler = new FestivalScheduler({ events, festivals: [dragon] });
    const lead = occurrence.preparationStartMinute - 1440;

    scheduler.tick(lead);
    const prep = () => events.all().filter((event) => event.definitionId === DRAGON_BOAT_PREP_EVENT_ID);
    expect(events.all().filter((event) => event.definitionId === "festival:dragon-boat")).toHaveLength(1);
    expect(prep()).toHaveLength(0);
    expect(scheduler.stats.rejected).toBe(1);

    events.cancel(occupied.event.id, "test frees the bank");
    scheduler.tick(lead + 1);
    expect(prep()).toHaveLength(1);
    expect(scheduler.stats.booked).toBe(2);
  });

  it("备粽窗口过期后不再拿过去的开始时间去重试", () => {
    const events = manager({ waterway: ["water-test"] }, [dragon], [DRAGON_BOAT_PREP_DEFINITION]);
    const blocker: CityEventDefinition = {
      id: "bank-blocker",
      category: "public",
      name: "河岸占位",
      durationMinutes: 60,
      venue: { kind: "waterway", venueIds: ["water-test"], capacity: 1 },
      weatherPolicy: "ignore",
    };
    events.registry.define(blocker);
    const occurrence = occurrenceOf(dragon);
    const prepStart = occurrence.startMinute - 60;
    const occupied = events.schedule("bank-blocker", prepStart - 30);
    if (!("event" in occupied)) throw new Error("blocker should book");
    const scheduler = new FestivalScheduler({ events, festivals: [dragon] });
    const lead = occurrence.preparationStartMinute - 1440;

    scheduler.tick(lead);
    expect(scheduler.stats.rejected).toBe(1);
    expect(scheduler.stats.retries).toBe(1);

    scheduler.tick(prepStart + 5);
    expect(scheduler.stats.rejected).toBe(1);
    expect(scheduler.stats.retries).toBe(1);
  });
  it("场地被占时拒绝并记下原因，场地一空就补订", () => {
    const streetFair: FestivalDefinition = {
      id: "qixi",
      name: "春市",
      category: "festival",
      month: 3,
      day: 3,
      startMinuteOfDay: 10 * 60,
      durationMinutes: 60,
      preparationMinutes: 60,
    };
    const events = manager({ street: ["street-a"] }, [streetFair]);
    const blocker: CityEventDefinition = {
      id: "blocker",
      category: "public",
      name: "占位集会",
      durationMinutes: 240,
      venue: { kind: "street", venueIds: ["street-a"], capacity: 10 },
      weatherPolicy: "ignore",
    };
    events.registry.define(blocker);
    const scheduler = new FestivalScheduler({ events, festivals: [streetFair], horizonMinutes: 4 * 1440 });
    const occurrence = occurrenceOf(streetFair);
    const occupied = events.schedule("blocker", occurrence.startMinute);
    if (!("event" in occupied)) throw new Error("blocker should book");
    const lead = occurrence.preparationStartMinute - 1440;

    scheduler.tick(lead);
    expect(scheduler.plan(lead).find((entry) => entry.festivalId === "qixi")?.rejection).toBe("venue-conflict");
    expect(scheduler.stats.rejected).toBe(1);
    expect(scheduler.stats.retries).toBe(1);

    events.cancel(occupied.event.id, "test frees the street");
    scheduler.tick(lead + 1);
    expect(scheduler.plan(lead + 1).find((entry) => entry.festivalId === "qixi")?.state).toBe("booked");
    expect(events.all().filter((event) => event.definitionId === "festival:qixi")).toHaveLength(1);
  });

  it("除夕与元日跨年连着排，各自拿到自己的场地", () => {
    const events = manager({ street: ["street-a", "street-b"] }, [eve, newYear]);
    const scheduler = new FestivalScheduler({ events, festivals: [eve, newYear] });
    // 除夕 is the last day of lunar year 1101; 元日 opens lunar year 1102.
    const eveOccurrence = occurrenceOf(eve);
    const nextYear = occurrenceOf(newYear, CALENDAR_YEAR + 1);
    expect(nextYear.startMinute).toBeGreaterThan(eveOccurrence.endMinute);

    scheduler.tick(eveOccurrence.preparationStartMinute - 1440);
    scheduler.tick(nextYear.preparationStartMinute - 1440);
    const plan = scheduler.plan(nextYear.preparationStartMinute - 1440);
    expect(plan.find((entry) => entry.festivalId === "new-years-eve")?.state).toBe("booked");
    expect(plan.find((entry) => entry.festivalId === "new-year")?.state).toBe("booked");
    expect(events.all()).toHaveLength(2);
    // One street is enough: the two windows do not overlap.
    const [first, second] = events.all().sort((a, b) => a.scheduledStart - b.scheduledStart);
    expect(second!.scheduledStart).toBeGreaterThanOrEqual(first!.scheduledEnd);

    scheduler.tick(nextYear.startMinute);
    const running = events.all().find((event) => event.definitionId === "festival:new-year");
    expect(running?.status).toBe("active");
  });

  it("上元五夜各订一场，夜与夜之间不重复也不占满整五天", () => {
    const lantern = festivalById("lantern-festival")!;
    const events = manager({ market: ["market-test"] }, [lantern]);
    const scheduler = new FestivalScheduler({ events, festivals: [lantern] });
    const occurrence = occurrenceOf(lantern);
    const lead = occurrence.preparationStartMinute - 1440;

    scheduler.tick(lead);
    const entries = scheduler.plan(lead).filter((entry) => entry.festivalId === "lantern-festival");
    expect(entries).toHaveLength(5);
    expect(entries.map((entry) => entry.startMinute)).toEqual(occurrence.windows.map((window) => window.startMinute));
    expect(entries.every((entry) => entry.windowCount === 5)).toBe(true);
    expect(new Set(entries.map((entry) => entry.eventId)).size).toBe(5);
    expect(events.all().filter((event) => event.definitionId === "festival:lantern-festival")).toHaveLength(5);

    const firstStart = occurrence.windows[0].startMinute;
    const secondStart = occurrence.windows[1].startMinute;
    const allLanterns = () =>
      events.all().filter((event) => event.definitionId === "festival:lantern-festival");
    scheduler.tick(firstStart + 60);
    expect(allLanterns().filter((event) => event.status !== "scheduled")).toHaveLength(1);
    expect(allLanterns().find((event) => event.scheduledStart === firstStart)?.status).toBe("active");
    scheduler.tick(secondStart + 60);
    const scheduled = allLanterns();
    expect(scheduled.find((event) => event.scheduledStart === firstStart)?.status).toBe("completed");
    expect(scheduled.find((event) => event.scheduledStart === secondStart)?.status).toBe("active");
    expect(scheduled.filter((event) => event.status !== "scheduled" && event.status !== "completed")).toHaveLength(1);
  });

  it("多夜活动到第三夜才接上时，仍能找到并订下剩余夜次", () => {
    const lantern = festivalById("lantern-festival")!;
    const events = manager({ market: ["market-test"] }, [lantern]);
    const scheduler = new FestivalScheduler({ events, festivals: [lantern] });
    const occurrence = occurrenceOf(lantern);
    const third = occurrence.windows[2];

    scheduler.tick(third.startMinute + 60);
    const entries = scheduler.plan(third.startMinute + 60).filter(
      (entry) => entry.festivalId === "lantern-festival",
    );
    expect(entries).toHaveLength(5);
    expect(entries.filter((entry) => entry.state === "missed")).toHaveLength(2);
    expect(entries.filter((entry) => entry.state === "booked")).toHaveLength(3);
    expect(events.all().filter((event) => event.definitionId === "festival:lantern-festival")).toHaveLength(3);
  });

  it("从节庆中途接上也能立刻active，已过去的记作missed", () => {
    const events = manager({ waterway: ["water-test"] }, [dragon]);
    const scheduler = new FestivalScheduler({ events, festivals: [dragon] });
    const occurrence = occurrenceOf(dragon);

    scheduler.tick(occurrence.startMinute + 30);
    const entry = scheduler.plan(occurrence.startMinute + 30).find((item) => item.festivalId === "dragon-boat");
    expect(entry?.state).toBe("booked");
    expect(events.get(entry!.eventId!)?.status).toBe("active");

    scheduler.tick(occurrence.endMinute + 60);
    expect(events.historyEntries()).toHaveLength(1);
  });
});
