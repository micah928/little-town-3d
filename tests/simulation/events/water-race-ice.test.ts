import { describe, expect, it } from "vitest";
import { CityEventManager } from "../../../src/simulation/events/event-manager";
import { createFestivalRegistry } from "../../../src/simulation/events/festival-events";
import { WATER_EVENT_VENUE_ID } from "../../../src/simulation/events/water-event-route";
import { RIVER_ICE_CLOSED_COVERAGE } from "../../../src/simulation/events/river-operations";
import type { WeatherSnapshot } from "../../../src/simulation/weather/weather-types";

const START = 1000;

function sky(iceCoverage: number): WeatherSnapshot {
  return {
    type: "overcast",
    intensity: 0.5,
    temperature: -4,
    windStrength: 1,
    startedAt: 0,
    label: "阴",
    season: "winter",
    iceCoverage,
  };
}

function manager(iceCoverage: number): CityEventManager {
  return new CityEventManager({
    seed: "water-race-ice",
    registry: createFestivalRegistry(),
    weather: () => sky(iceCoverage),
    venueCapacity: () => 600,
    venuesByKind: (kind) => (kind === "waterway" ? [WATER_EVENT_VENUE_ID] : []),
  });
}

function book(events: CityEventManager, definitionId: string): void {
  const result = events.schedule(definitionId, START, { preparationMinutes: 0, announcementMinutes: 0 });
  if ("rejected" in result) throw new Error(result.rejected);
}

describe("water race under river ice", () => {
  it("postpones the race instead of opening on a frozen channel", () => {
    const events = manager(RIVER_ICE_CLOSED_COVERAGE + 0.02);
    book(events, "festival:dragon-boat");
    events.tick(START);
    const race = events.all().find((event) => event.definitionId === "festival:dragon-boat");
    expect(race?.status).toBe("postponed");
    expect(race?.reason).toContain("河冰封航");
    expect(race?.scheduledStart).toBe(START + 120);
  });

  it("opens the same race when the channel is clear", () => {
    const events = manager(RIVER_ICE_CLOSED_COVERAGE - 0.2);
    book(events, "festival:dragon-boat");
    events.tick(START);
    const race = events.all().find((event) => event.definitionId === "festival:dragon-boat");
    expect(race?.status).toBe("active");
  });

  it("leaves a street festival alone even when the river is frozen", () => {
    const events = new CityEventManager({
      seed: "water-race-ice-street",
      registry: createFestivalRegistry(),
      weather: () => sky(0.97),
      venueCapacity: () => 600,
      venuesByKind: (kind) => (kind === "market" ? ["market-1"] : []),
    });
    book(events, "festival:lantern-festival");
    events.tick(START);
    const festival = events.all().find((event) => event.definitionId === "festival:lantern-festival");
    expect(festival?.status).toBe("active");
  });
});
