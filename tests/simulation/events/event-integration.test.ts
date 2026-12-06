import { describe, expect, it } from "vitest";
import { initializeTownSimulation } from "../../../src/simulation/initialize-town-simulation";
import { cityConfig } from "../../../src/world/city-scale";
import { generateTown } from "../../../src/world/generation";

const town = generateTown({ config: cityConfig("stage6") });

describe("事件层接进引擎", () => {
  it("引擎逐分钟推进事件，快照带上窗口与场地占用", () => {
    const simulation = initializeTownSimulation(town, { startMinuteOfDay: 5 * 60, targetResidents: 120 });
    const { engine, events } = simulation;

    events.registry.define({
      id: "test-gathering",
      category: "public",
      name: "测试集会",
      durationMinutes: 60,
      preparationMinutes: 30,
      announcementMinutes: 15,
      venue: { kind: "market", venueIds: [], capacity: 80 },
      weatherPolicy: "ignore",
    });

    const start = engine.clock.totalMinutes + 60;
    const booked = events.schedule("test-gathering", start);
    if (!("event" in booked)) throw new Error(`expected a booking, got ${booked.rejected}`);
    expect(simulation.context.locations.marketRoads).toContain(booked.event.venueId);

    engine.fastForward(30);
    expect(events.get(booked.event.id)?.status).toBe("preparing");
    // The calendar may also be running its own observance on the same morning.
    expect(engine.snapshot().events?.counts.preparing).toBeGreaterThanOrEqual(1);
    expect(
      engine.snapshot().events?.reservations.some((reservation) => reservation.eventId === booked.event.id),
    ).toBe(true);

    engine.fastForward(30);
    expect(events.get(booked.event.id)?.status).toBe("active");
    expect(engine.snapshot().events?.live.some((view) => view.name === "测试集会")).toBe(true);

    engine.fastForward(60);
    expect(events.get(booked.event.id)?.status).toBe("completed");
    expect(events.historyEntries().filter((entry) => entry.eventId === booked.event.id)).toHaveLength(1);
    expect(engine.snapshot().events?.counts.completed).toBeGreaterThanOrEqual(1);
    expect(
      engine.snapshot().events?.reservations.some((reservation) => reservation.eventId === booked.event.id),
    ).toBe(false);
  }, 60_000);

  it("同一块场地的时间窗重叠被拒，错开就放行", () => {
    const simulation = initializeTownSimulation(town, { startMinuteOfDay: 6 * 60, targetResidents: 80 });
    const { events } = simulation;
    const venueId = simulation.context.locations.marketRoads[0];
    events.registry.define({
      id: "test-two",
      category: "public",
      name: "双场",
      durationMinutes: 120,
      venue: { kind: "market", venueIds: [venueId], capacity: 60 },
      weatherPolicy: "ignore",
    });
    const first = events.schedule("test-two", 6 * 60 + 60);
    expect("event" in first).toBe(true);
    expect(events.schedule("test-two", 6 * 60 + 90)).toEqual({ rejected: "venue-conflict" });
    // The same street is free again once the first window has closed.
    const later = events.schedule("test-two", 6 * 60 + 60 + 120);
    expect("event" in later).toBe(true);
  }, 60_000);
});
