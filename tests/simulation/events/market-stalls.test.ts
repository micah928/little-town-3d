import { describe, expect, it } from "vitest";
import { cityConfig } from "../../../src/world/city-scale";
import { generateTown } from "../../../src/world/generation";
import { initializeTownSimulation } from "../../../src/simulation/initialize-town-simulation";
import { festivalOccurrences } from "../../../src/simulation/calendar/calendar";
import { MINUTES_PER_DAY, type FestivalOccurrence } from "../../../src/simulation/calendar/calendar-types";
import { festivalById } from "../../../src/simulation/calendar/festival-catalog";

/**
 * The lantern fair is the shipped proof that stalls come from the economy:
 * a real festival books a real market street, and every awning on it belongs to
 * a shop that already held stock.
 */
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

// 正月十五 17:00: the lantern fair opens and the scheduler books it on first tick.
const lantern = occurrenceFor("lantern-festival");
const startTotalMinutes = lantern.startMinute;
const startMinuteOfDay = startTotalMinutes % MINUTES_PER_DAY;
const simulation = initializeTownSimulation(town, {
  startMinuteOfDay,
  startTotalMinutes,
  targetResidents: 120,
  forcedWeather: "clear",
});

describe("market stalls from a running festival", () => {
  it("opens stalls for the lantern fair and closes them afterwards", () => {
    simulation.engine.fastForward(2);
    const snapshot = simulation.engine.snapshot();
    expect(snapshot.events?.activeCount).toBeGreaterThan(0);

    const stalls = simulation.engine.stallSnapshot() ?? [];
    expect(stalls.length).toBeGreaterThan(0);
    expect(stalls.length).toBeLessThanOrEqual(18);

    const residentIds = new Set(simulation.world.residents.map((resident) => resident.id));
    const businessIds = new Set(simulation.economy.businesses.map((business) => business.id));
    const knownInventory = new Set(simulation.economy.businesses.map((business) => business.inventoryId));
    const venueIds = new Set<string>((snapshot.events?.live ?? []).map((event) => event.venueId));

    const standing = simulation.stalls.all();
    expect(standing.length).toBe(stalls.length);
    for (let i = 0; i < stalls.length; i += 1) {
      const stall = stalls[i]!;
      const record = standing[i]!;
      expect(stall.isOpen).toBe(true);
      expect(venueIds.has(stall.venueId)).toBe(true);
      expect(businessIds.has(record.businessId)).toBe(true);
      expect(knownInventory.has(record.inventoryId)).toBe(true);
      expect(stall.units).toBeGreaterThan(0);
      expect(stall.units).toBeLessThanOrEqual(stall.capacity);
      expect(stall.goods.reduce((sum, line) => sum + line.units, 0)).toBe(stall.units);
      expect(stall.goods.reduce((sum, line) => sum + line.capacity, 0)).toBe(stall.capacity);
      expect(stall.goods.every((line) => line.units > 0 && line.units <= line.capacity)).toBe(true);
      expect(simulation.economy.inventories.quantityOf(record.inventoryId, stall.goodsId)).toBeGreaterThan(0);
      if (record.merchantResidentId) expect(residentIds.has(record.merchantResidentId)).toBe(true);
      expect(Number.isFinite(stall.x) && Number.isFinite(stall.z)).toBe(true);
    }
    // The fair is a lantern market: at least one stall actually sells its featured goods,
    // and shops that carry both featured goods lay out both piles on one table.
    expect(stalls.some((stall) => stall.goodsId === "festival-lantern")).toBe(true);
    expect(stalls.some((stall) => stall.goods.length > 1)).toBe(true);
    expect(
      stalls
        .filter((stall) => stall.goods.length > 1)
        .every((stall) => stall.goods.every((line) => ["festival-lantern", "lamp"].includes(line.goodsId))),
    ).toBe(true);

    // Same minute again: the fair keeps its stalls instead of building a second row.
    simulation.engine.fastForward(1);
    const again = simulation.engine.stallSnapshot() ?? [];
    expect(again.map((stall) => stall.id)).toEqual(stalls.map((stall) => stall.id));

    // Morning after: the fair is over and no awning is left standing.
    simulation.engine.fastForward(500);
    expect(simulation.engine.snapshot().events?.activeCount).toBe(0);
    expect(simulation.engine.stallSnapshot() ?? []).toEqual([]);
    expect(simulation.stalls.stats().stalls).toBe(0);
  });
});