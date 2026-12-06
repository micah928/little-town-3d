import { describe, expect, it } from "vitest";
import { UrbanEcology } from "../../../src/simulation/ecology/urban-ecology";
import type { CityEvent } from "../../../src/simulation/events/event-types";

interface HostState {
  events: CityEvent[];
  nextId: number;
  refuse: boolean;
  requests: { definitionId: string; startMinute: number }[];
}

function host(): { state: HostState; host: ConstructorParameters<typeof UrbanEcology>[0]["events"] } {
  const state: HostState = { events: [], nextId: 1, refuse: false, requests: [] };
  return {
    state,
    host: {
      all: () => state.events,
      schedule: (definitionId: string, startMinute: number) => {
        state.requests.push({ definitionId, startMinute });
        if (state.refuse) return { rejected: "venue-conflict" as const };
        const event: CityEvent = {
          id: `ev-${state.nextId++}`,
          definitionId,
          category: "public",
          name: definitionId,
          scheduledStart: startMinute,
          scheduledEnd: startMinute + 90,
          status: "scheduled",
          venueId: "edge-001",
          capacity: 100,
          seed: "seed",
          postponeCount: 0,
          participants: 0,
        };
        state.events.push(event);
        return { event };
      },
    },
  };
}

function live(count: number): CityEvent[] {
  return Array.from({ length: count }, (_item, index) => ({
    id: `live-${index}`,
    definitionId: "market-day",
    category: "market" as const,
    name: "街市集",
    scheduledStart: 0,
    scheduledEnd: 240,
    status: "active" as const,
    venueId: `edge-${index}`,
    capacity: 100,
    seed: "seed",
    postponeCount: 0,
    participants: 0,
  }));
}

describe("urban ecology", () => {
  it("only fires when a measurement crosses the line", () => {
    const { state, host: events } = host();
    let crowd = 20;
    let bare = 0;
    const ecology = new UrbanEcology({
      events,
      gatherings: () => [{ locationId: "edge-market", count: crowd }],
      publicSpaces: new Set(["edge-market"]),
      shortages: () => ({ outOfStock: bare, lowStock: 2 }),
      thresholds: { crowd: 45, shortage: 4 },
    });
    ecology.tick(600);
    expect(state.requests).toHaveLength(0);

    crowd = 52;
    ecology.tick(620);
    expect(state.requests).toHaveLength(1);
    expect(state.requests[0]!.definitionId).toBe("street-performance");
    expect(state.requests[0]!.startMinute).toBe(650);

    bare = 6;
    ecology.tick(640);
    expect(state.requests).toHaveLength(2);
    expect(state.requests[1]!.definitionId).toBe("supply-convoy");
    expect(state.requests[1]!.startMinute).toBe(685);

    const snapshot = ecology.snapshot();
    expect(snapshot.signals).toHaveLength(2);
    expect(snapshot.counters.crowdSignals).toBe(1);
    expect(snapshot.counters.shortageSignals).toBe(1);
    expect(snapshot.signals[0]!.metric).toBe(52);
    expect(snapshot.signals[0]!.threshold).toBe(45);
    expect(snapshot.signals[0]!.eventId).toBeDefined();
  });

  it("respects the cooldown and the daily limit", () => {
    const { state, host: events } = host();
    const ecology = new UrbanEcology({
      events,
      gatherings: () => [{ locationId: "edge-market", count: 80 }],
      shortages: () => ({ outOfStock: 0, lowStock: 0 }),
      thresholds: { crowd: 45, cooldownMinutes: 240, dailyLimit: 2 },
    });
    ecology.tick(600);
    expect(state.requests).toHaveLength(1);
    // Still crowded a minute later, but the same trigger is cooling down.
    ecology.tick(601);
    expect(state.requests).toHaveLength(1);
    ecology.tick(845);
    expect(state.requests).toHaveLength(2);
    ecology.tick(1200);
    expect(state.requests).toHaveLength(2);
  });

  it("stands down while the town is already busy", () => {
    const { state, host: events } = host();
    state.events.push(...live(2));
    const ecology = new UrbanEcology({
      events,
      gatherings: () => [{ locationId: "edge-market", count: 90 }],
      shortages: () => ({ outOfStock: 9, lowStock: 0 }),
      thresholds: { crowd: 45, shortage: 4, maxLive: 2 },
    });
    ecology.tick(600);
    expect(state.requests).toHaveLength(0);
    expect(ecology.snapshot().liveEvents).toBe(2);
  });

  it("ignores crowds that are not on public ground", () => {
    const { state, host: events } = host();
    const ecology = new UrbanEcology({
      events,
      gatherings: () => [{ locationId: "bldg-0100", count: 120 }],
      publicSpaces: new Set(["edge-market"]),
      shortages: () => ({ outOfStock: 0, lowStock: 0 }),
      thresholds: { crowd: 45 },
    });
    ecology.tick(600);
    expect(state.requests).toHaveLength(0);
  });

  it("records a refusal when the manager has no venue", () => {
    const { state, host: events } = host();
    state.refuse = true;
    const ecology = new UrbanEcology({
      events,
      gatherings: () => [{ locationId: "edge-market", count: 70 }],
      shortages: () => ({ outOfStock: 0, lowStock: 0 }),
      thresholds: { crowd: 45 },
    });
    ecology.tick(600);
    const snapshot = ecology.snapshot();
    expect(snapshot.signals).toHaveLength(0);
    expect(snapshot.counters.refused).toBe(1);
    // A refusal does not start the cooldown: the next scan may try again.
    ecology.tick(660);
    expect(state.requests).toHaveLength(2);
  });

  it("resets the daily budget at midnight", () => {
    const { state, host: events } = host();
    const ecology = new UrbanEcology({
      events,
      gatherings: () => [{ locationId: "edge-market", count: 80 }],
      shortages: () => ({ outOfStock: 0, lowStock: 0 }),
      thresholds: { crowd: 45, cooldownMinutes: 60, dailyLimit: 1 },
    });
    ecology.tick(1000);
    expect(state.requests).toHaveLength(1);
    ecology.tick(1100);
    expect(state.requests).toHaveLength(1);
    ecology.tick(1500);
    expect(state.requests).toHaveLength(2);
  });
});
