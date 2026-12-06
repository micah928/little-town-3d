import { describe, expect, it } from "vitest";
import { generateTown } from "../../../src/world/generation";
import { cityConfig } from "../../../src/world/city-scale";
import { initializeTownSimulation } from "../../../src/simulation/initialize-town-simulation";
import { festivalOccurrences } from "../../../src/simulation/calendar/calendar";
import { MINUTES_PER_DAY, type FestivalOccurrence } from "../../../src/simulation/calendar/calendar-types";
import { festivalById } from "../../../src/simulation/calendar/festival-catalog";

/**
 * The first closed loop of stage 8: a festival draws a crowd, the crowd buys at
 * the stalls, and every purchase moves real money and real stock. Nothing in the
 * chain may invent either.
 */
/** Day 0 is 1101-02-04, so a festival year here is a real Gregorian year. */
const CALENDAR_YEAR = 1101;

function occurrenceFor(id: string, year = CALENDAR_YEAR): FestivalOccurrence {
  const definition = festivalById(id);
  if (!definition) throw new Error(`unknown festival ${id}`);
  const [occurrence] = festivalOccurrences([definition], year);
  if (!occurrence) throw new Error(`no occurrence for ${id} in ${year}`);
  return occurrence;
}

describe("festival commerce loop", () => {
  it("turns a lantern market into sales of real stock", () => {
    const town = generateTown({ config: cityConfig("stage6") });
    // 正月十五 17:00, the real date the lantern market opens in 1101.
    const lanternStart = occurrenceFor("lantern-festival").startMinute;
    const simulation = initializeTownSimulation(town, {
      startMinuteOfDay: (lanternStart % MINUTES_PER_DAY) - 5,
      startTotalMinutes: lanternStart - 5,
      targetResidents: 120,
      forcedWeather: "clear",
    });

    const moneyBefore = simulation.economy.accounts.totalMoney();
    const stallsKnown = () => simulation.stalls.all();
    const stockOf = (stallId: string): number => {
      const stall = stallsKnown().find((item) => item.id === stallId)!;
      return simulation.economy.inventories.quantityOf(stall.inventoryId, stall.goodsId);
    };

    simulation.engine.fastForward(20);
    const live = simulation.engine.eventSnapshot()!.live;
    expect(live.some((event) => event.definitionId === "festival:lantern-festival")).toBe(true);
    // The shops now know a market is running: longer walks are worth it and each
    // household gets one extra errand.
    expect(simulation.economy.shopping.festivalEffect().intentBonus).toBe(1);
    expect(simulation.economy.shopping.festivalEffect().walkFactor).toBeCloseTo(0.8, 5);
    expect(simulation.stalls.all().length).toBeGreaterThan(0);

    const before = new Map(stallsKnown().map((stall) => [stall.id, stockOf(stall.id)]));
    simulation.engine.fastForward(70);

    const summary = simulation.stallTrade.summary();
    expect(summary.sales).toBeGreaterThan(0);
    expect(summary.revenue).toBeGreaterThan(0);
    // Every unit sold left a real shelf.
    let stockDropped = 0;
    for (const stall of stallsKnown()) {
      const was = before.get(stall.id);
      if (was === undefined) continue;
      if (stockOf(stall.id) < was) stockDropped += 1;
    }
    expect(stockDropped).toBeGreaterThan(0);
    // Money moved between accounts; the town's total is untouched.
    expect(simulation.economy.accounts.totalMoney()).toBe(moneyBefore);
    const totals = simulation.economy.ledger.totals();
    expect(totals.credit).toBe(totals.debit);

    // The last hour still trades; the overlay lifts only when the market closes.
    simulation.engine.fastForward(300);
    expect(simulation.economy.shopping.festivalEffect().intentBonus).toBe(1);
    simulation.engine.fastForward(140);
    const effect = simulation.economy.shopping.festivalEffect();
    expect(effect.intentBonus).toBe(0);
    expect(effect.walkFactor).toBe(1);
    expect(simulation.stalls.all().length).toBe(0);
  }, 120_000);
});
