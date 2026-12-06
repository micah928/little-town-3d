import { describe, expect, it } from "vitest";
import {
  FESTIVAL_WALK_FACTOR,
  festivalShoppingEffect,
  tradesInTheStreet,
} from "../../../src/simulation/events/festival-demand";
import type { CityEvent, CityEventCategory, CityEventStatus } from "../../../src/simulation/events/event-types";

let serial = 0;

function event(input: {
  id?: string;
  definitionId?: string;
  category: CityEventCategory;
  status: CityEventStatus;
  tags?: readonly string[];
}): CityEvent {
  serial += 1;
  return {
    id: input.id ?? `ev-${serial}`,
    definitionId: input.definitionId ?? "market-day",
    category: input.category,
    name: "街市集",
    scheduledStart: 0,
    scheduledEnd: 120,
    status: input.status,
    venueId: "edge-001",
    capacity: 100,
    seed: "seed",
    postponeCount: 0,
    participants: 0,
    ...(input.tags ? { tags: input.tags } : {}),
  };
}

describe("festival demand", () => {
  it("does nothing when the streets are quiet", () => {
    const effect = festivalShoppingEffect([]);
    expect(effect.walkFactor).toBe(1);
    expect(effect.intentBonus).toBe(0);
    expect(effect.eventIds).toEqual([]);
    expect(effect.goods).toEqual([]);
  });

  it("makes a running market worth the walk", () => {
    const effect = festivalShoppingEffect([event({ category: "market", status: "active" })]);
    expect(effect.walkFactor).toBe(FESTIVAL_WALK_FACTOR);
    expect(effect.intentBonus).toBe(1);
  });

  it("counts the peak, not the plan", () => {
    expect(tradesInTheStreet(event({ category: "market", status: "scheduled" }))).toBe(false);
    expect(tradesInTheStreet(event({ category: "market", status: "preparing" }))).toBe(false);
    expect(tradesInTheStreet(event({ category: "market", status: "completed" }))).toBe(false);
    expect(tradesInTheStreet(event({ category: "market", status: "peak" }))).toBe(true);
    // The last hour still trades: the stalls are open until the crowd leaves.
    expect(tradesInTheStreet(event({ category: "market", status: "winding-down" }))).toBe(true);
  });

  it("reads the tags, so a performance that draws stalls also counts", () => {
    const effect = festivalShoppingEffect([event({ category: "public", status: "active", tags: ["stalls"] })]);
    expect(effect.intentBonus).toBe(1);
  });

  it("does not stack two markets into double demand", () => {
    const effect = festivalShoppingEffect([
      event({ id: "a", category: "market", status: "active" }),
      event({ id: "b", category: "festival", status: "peak" }),
    ]);
    expect(effect.intentBonus).toBe(1);
    expect(effect.walkFactor).toBe(FESTIVAL_WALK_FACTOR);
    expect(effect.eventIds).toHaveLength(2);
  });

  it("carries the seasonal goods a running festival features", () => {
    const effect = festivalShoppingEffect([
      event({ definitionId: "festival:lantern-festival", category: "festival", status: "active" }),
      event({ definitionId: "festival:mid-autumn", category: "festival", status: "peak" }),
    ]);
    expect(effect.goods).toEqual(expect.arrayContaining(["festival-lantern", "lamp", "mooncake"]));
    expect(new Set(effect.goods).size).toBe(effect.goods.length);
  });

  it("does not invent goods for an ordinary market", () => {
    const effect = festivalShoppingEffect([event({ category: "market", status: "active" })]);
    expect(effect.goods).toEqual([]);
  });
});
