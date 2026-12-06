import { describe, expect, it } from "vitest";
import { festivalOccurrences } from "../../../src/simulation/calendar/calendar";
import type { FestivalOccurrence } from "../../../src/simulation/calendar/calendar-types";
import { festivalById } from "../../../src/simulation/calendar/festival-catalog";
import { WATER_EVENT_VENUE_ID, waterEventLanes } from "../../../src/simulation/events/water-event-route";
import { initializeTownSimulation } from "../../../src/simulation/initialize-town-simulation";
import { cityConfig } from "../../../src/world/city-scale";
import { generateTown } from "../../../src/world/generation";

const town = generateTown({ config: cityConfig("stage6") });
/** Day 0 is 1101-02-04, so a festival year here is a real Gregorian year. */
const CALENDAR_YEAR = 1101;

function occurrenceFor(id: string, year = CALENDAR_YEAR): FestivalOccurrence {
  const definition = festivalById(id);
  if (!definition) throw new Error(`unknown festival ${id}`);
  const [occurrence] = festivalOccurrences([definition], year);
  if (!occurrence) throw new Error(`no occurrence for ${id} in ${year}`);
  return occurrence;
}
const lantern = occurrenceFor("lantern-festival");
const dragonBoat = occurrenceFor("dragon-boat");

describe("节庆接进整座城市", () => {
  it("元宵按日程自动开场，场地来自真实街市，日历与事件快照同步", () => {
    const simulation = initializeTownSimulation(town, {
      startMinuteOfDay: 17 * 60,
      startTotalMinutes: lantern.startMinute - 30,
      forcedWeather: "clear",
      targetResidents: 120,
    });
    const { engine, festivals } = simulation;

    engine.fastForward(30);
    const running = festivals.events
      .all()
      .find((event) => event.definitionId === "festival:lantern-festival");
    expect(running).toBeDefined();
    expect(running!.status).toBe("active");
    expect(simulation.context.locations.marketRoads).toContain(running!.venueId);
    expect(engine.snapshot().events?.live.some((view) => view.definitionId === "festival:lantern-festival")).toBe(true);
    expect(engine.snapshot().calendar?.activeFestivals.map((entry) => entry.id)).toContain("lantern-festival");
    expect(engine.snapshot().riverPolicy?.level).toBe("lantern-zone");
    expect(engine.snapshot().riverPolicy?.closed).toBe(false);
    expect(festivals.stats.booked).toBeGreaterThanOrEqual(1);

    engine.fastForward(8 * 60);
    expect(running!.status).toBe("completed");
    const history = festivals.events.historyEntries();
    expect(history).toHaveLength(1);
    expect(history[0]!.name).toBe("元宵");
    const reservations = engine.snapshot().events?.reservations ?? [];
    expect(reservations).toHaveLength(lantern.windows.length - 1);
    expect(reservations.map((entry) => entry.start).sort((a, b) => a - b)).toEqual(
      lantern.windows.slice(1).map((window) => window.startMinute),
    );
  }, 60_000);

  it("停在元宵正场初始化时，活动与摊位已在当前分钟就位", () => {
    const simulation = initializeTownSimulation(town, {
      startMinuteOfDay: 20 * 60,
      startTotalMinutes: lantern.startMinute + 60,
      forcedWeather: "clear",
      targetResidents: 120,
    });

    const running = simulation.festivals.events
      .all()
      .find((event) => event.definitionId === "festival:lantern-festival");
    expect(running?.status).toBe("active");
    expect(simulation.stalls.all().length).toBeGreaterThan(0);
    expect(simulation.engine.snapshot().stalls?.length).toBeGreaterThan(0);
    expect(simulation.engine.snapshot().events?.live.some((view) => view.definitionId === "festival:lantern-festival")).toBe(true);
  }, 60_000);

  it("端午订的是河上赛道，真船能上去划", () => {
    const simulation = initializeTownSimulation(town, {
      startMinuteOfDay: 9 * 60,
      startTotalMinutes: dragonBoat.startMinute - 1,
      forcedWeather: "clear",
      targetResidents: 120,
    });
    const { engine, festivals, festivalWater } = simulation;
    expect(festivalWater).not.toBeNull();
    expect(festivalWater!.length).toBeGreaterThanOrEqual(100);

    engine.fastForward(1);
    const race = festivals.events.all().find((event) => event.definitionId === "festival:dragon-boat");
    expect(race?.status).toBe("active");
    expect(race?.venueId).toBe(WATER_EVENT_VENUE_ID);
    expect(race!.scheduledEnd).toBe(dragonBoat.endMinute);
    expect(engine.snapshot().riverPolicy?.level).toBe("race-course");
    expect(engine.snapshot().riverPolicy?.closed).toBe(true);

    const lane = waterEventLanes(festivalWater!, 3)[0]!;
    const boats = simulation.transport.boats;
    // The course now runs between two arches, so a hull on the far side joins
    // from the end it is nearest to — the same rule the director uses.
    const head = lane.points[0]!;
    const tail = lane.points[lane.points.length - 1]!;
    const join = (id: string): boolean => {
      const hull = boats.agent(id);
      if (!hull) return false;
      const from = hull.frame.entity.position;
      const points =
        Math.hypot(from.x - head.x, from.z - head.z) <= Math.hypot(from.x - tail.x, from.z - tail.z)
          ? lane.points
          : [...lane.points].reverse();
      return boats.cruise(id, points, "festival:dragon-boat");
    };
    // A berth behind an arch, or a hull that is already carrying cargo, is
    // refused by cruise(); take the first hull the fleet actually accepts.
    const hullId = boats.agents.map((hull) => hull.id).find(join);
    expect(hullId).toBeDefined();
    const before = { ...boats.agent(hullId!)!.frame.entity.position };
    // The river is busy now: a hull may wait a minute for an arch. What matters
    // is that it does move on the course, not that it moves in the first minute.
    let moved = 0;
    for (let minute = 0; minute < 20 && moved <= 5; minute += 1) {
      engine.fastForward(1);
      const after = boats.agent(hullId!)!.frame.entity.position;
      moved = Math.hypot(after.x - before.x, after.z - before.z);
    }
    expect(moved).toBeGreaterThan(5);
  }, 60_000);
});
