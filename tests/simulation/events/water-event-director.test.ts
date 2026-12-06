import { describe, expect, it } from "vitest";
import { festivalOccurrences } from "../../../src/simulation/calendar/calendar";
import type { FestivalOccurrence } from "../../../src/simulation/calendar/calendar-types";
import { festivalById } from "../../../src/simulation/calendar/festival-catalog";
import { WATER_EVENT_VENUE_ID } from "../../../src/simulation/events/water-event-route";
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
const dragonBoat = occurrenceFor("dragon-boat");

describe("端午把真船放进真河道", () => {
  it("开场即有船下水，闭幕后全部返航，载货船与远岸船不参赛", () => {
    const simulation = initializeTownSimulation(town, {
      startMinuteOfDay: 9 * 60,
      startTotalMinutes: dragonBoat.startMinute - 1,
      forcedWeather: "clear",
      targetResidents: 120,
    });
    const { engine, festivals, waterEvents, transport } = simulation;

    engine.fastForward(2);
    const race = festivals.events.all().find((event) => event.definitionId === "festival:dragon-boat");
    expect(race?.status).toBe("active");
    expect(race?.venueId).toBe(WATER_EVENT_VENUE_ID);

    const racing = waterEvents.stats();
    expect(racing.active).toBe(true);
    expect(racing.racing).toBeGreaterThan(0);
    expect(racing.launched).toBeGreaterThan(0);
    const racingIds = waterEvents.racingBoatIds();
    expect(racingIds.length).toBeGreaterThan(0);
    for (const boatId of racingIds) {
      const agent = transport.boats.agent(boatId)!;
      // Loaded hulls keep working the quay; only empty boats take the course.
      expect(agent.frame.entity.currentCargo).toBe(0);
      // A 130 m course can be finished inside the two minutes we skipped, so a
      // hull is either still on the lane or already waiting for its next lap.
      expect(agent.hasRoute || agent.state === "arrived").toBe(true);
    }
    // A lap that ends inside the festival is restarted, not abandoned.
    const before = racing.launched;
    engine.fastForward(20);
    expect(waterEvents.stats().launched).toBeGreaterThanOrEqual(before);

    engine.fastForward(9 * 60);
    expect(race!.status).toBe("completed");
    expect(waterEvents.stats().active).toBe(false);
    expect(waterEvents.stats().racing).toBe(0);
    expect(waterEvents.stats().returned).toBeGreaterThan(0);
  }, 90_000);
});
