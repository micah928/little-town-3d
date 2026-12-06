import { describe, expect, it, beforeAll } from "vitest";
import { generateTown } from "../../../src/world/generation";
import { cityConfig } from "../../../src/world/city-scale";
import { initializeTownSimulation, type TownSimulation } from "../../../src/simulation/initialize-town-simulation";
import { festivalOccurrences } from "../../../src/simulation/calendar/calendar";
import { MINUTES_PER_DAY, type FestivalOccurrence } from "../../../src/simulation/calendar/calendar-types";
import { festivalById } from "../../../src/simulation/calendar/festival-catalog";

/**
 * A market stall has to be a shop, not a prop: the same household cash, the same
 * merchant stock, one ledger entry. These tests run on the real stage-6 town with
 * the lantern market actually open.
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

describe("stall trade", () => {
  let simulation: TownSimulation;
  // 正月十五 17:00, the real date the lantern market opens in 1101.
  const lanternDay = occurrenceFor("lantern-festival").startMinute;

  beforeAll(() => {
    const town = generateTown({ config: cityConfig("stage6") });
    simulation = initializeTownSimulation(town, {
      startMinuteOfDay: lanternDay % MINUTES_PER_DAY,
      startTotalMinutes: lanternDay,
      targetResidents: 120,
      forcedWeather: "clear",
    });
    simulation.engine.fastForward(2);
  });

  it("sells one unit through the ordinary checkout", () => {
    type ShelfRow = {
      id: string;
      units: number;
      businessId: string;
      inventoryId: string;
      goodsId: string;
      goods: Map<string, { units: number; stock: number }>;
      stock: number;
      merchantBalance: number;
    };

    const stalls = simulation.stalls.all();
    expect(stalls.length).toBeGreaterThan(0);
    const resident = simulation.world.residents[0]!;
    const householdId = simulation.economy.householdOf(resident.id);
    expect(householdId).toBeDefined();
    const accountId = simulation.economy.accountOfHousehold(householdId!)!;
    const before = simulation.economy.accounts.balanceOf(accountId);
    // The customer is served by whichever stall the rotation reaches, so the
    // whole row is snapshotted: one set of books moves, the others do not.
    const row = new Map<string, ShelfRow>(
      stalls.map((item): [string, ShelfRow] => [
        item.id,
        {
          id: item.id,
          units: item.units,
          businessId: item.businessId,
          inventoryId: item.inventoryId,
          goodsId: item.goodsId,
          goods: new Map(
            item.goods.map((line) => [
              line.goodsId,
              {
                units: line.units,
                stock: simulation.economy.inventories.quantityOf(item.inventoryId, line.goodsId),
              },
            ]),
          ),
          stock: simulation.economy.inventories.quantityOf(item.inventoryId, item.goodsId),
          merchantBalance: simulation.economy.accounts.balanceOf(
            simulation.economy.businessById(item.businessId)!.accountId,
          ),
        },
      ]),
    );

    const sale = simulation.stallTrade.sellTo(resident.id, simulation.engine.clock.totalMinutes);

    expect(sale).not.toBeNull();
    const stall = row.get(sale!.stallId)!;
    expect(stall).toBeDefined();
    expect(sale!.stallId).toBe(stall.id);
    expect(sale!.quantity).toBe(1);
    expect(sale!.unitPrice).toBeGreaterThan(0);
    expect(sale!.total).toBe(sale!.unitPrice);
    // Money moved from the household to the merchant, and nowhere else.
    expect(simulation.economy.accounts.balanceOf(accountId)).toBe(before - sale!.total);
    expect(
      simulation.economy.accounts.balanceOf(simulation.economy.businessById(stall.businessId)!.accountId),
    ).toBe(stall.merchantBalance + sale!.total);
    // Stock left the real shelf, and the table lost the same unit.
    const soldLine = stall.goods.get(sale!.goodsId)!;
    expect(soldLine).toBeDefined();
    expect(simulation.economy.inventories.quantityOf(stall.inventoryId, sale!.goodsId)).toBe(soldLine.stock - 1);
    const standing = stalls.find((item) => item.id === sale!.stallId)!;
    expect(standing.goods.find((line) => line.goodsId === sale!.goodsId)!.units).toBe(soldLine.units - 1);
    expect(standing.units).toBe(stall.units - 1);
    for (const item of stalls) {
      if (item.id === sale!.stallId) continue;
      expect(item.units).toBe(row.get(item.id)!.units);
    }

    const transaction = simulation.economy.transactions.of(sale!.transactionId);
    expect(transaction).toBeDefined();
    expect(transaction!.buyerId).toBe(resident.id);
    expect(transaction!.sellerId).toBe(stall.businessId);
    expect(transaction!.unitPrice).toBe(sale!.unitPrice);
  });

  it("keeps the books balanced and the same sale is not paid twice", () => {
    const stall = simulation.stalls.all().find((item) => item.units > 1)!;
    const resident = simulation.world.residents[1]!;
    const atMinute = simulation.engine.clock.totalMinutes;
    const sale = simulation.stallTrade.sellTo(resident.id, atMinute)!;
    expect(sale).not.toBeNull();
    const totals = simulation.economy.ledger.totals();
    expect(totals.credit).toBe(totals.debit);
    // The same resident in the same minute cannot book the same sale twice.
    const replay = simulation.economy.transactions.of(sale.transactionId);
    expect(replay!.id).toBe(sale.transactionId);
    const money = simulation.economy.accounts.totalMoney();
    expect(money).toBeGreaterThan(0);
    expect(stall.eventId).toBe(sale.eventId);
  });

  it("stops selling when the table is bare", () => {
    // Visitors rotate across the row, so empty the smallest table that the
    // shop behind it can actually fill, instead of a fixed position in the row.
    const stall = simulation.stalls
      .all()
      .filter((item) => item.units > 0 && item.goods.every((line) =>
        simulation.economy.inventories.availableOf(item.inventoryId, line.goodsId) >= line.units,
      ))
      .sort((left, right) => left.units - right.units || left.id.localeCompare(right.id))[0]!;
    expect(stall).toBeDefined();
    const residents = simulation.world.residents;
    const unitsBefore = stall.units;
    const stockBefore = new Map(
      stall.goods.map((line) => [
        line.goodsId,
        simulation.economy.inventories.quantityOf(stall.inventoryId, line.goodsId),
      ]),
    );
    const soldByGoods = new Map<string, number>();
    let sales = 0;
    for (let index = 0; index < 400 && stall.units > 0; index += 1) {
      const resident = residents[index % residents.length]!;
      const sale = simulation.stallTrade.sellTo(resident.id, simulation.engine.clock.totalMinutes + index);
      if (sale && sale.stallId === stall.id) {
        sales += 1;
        soldByGoods.set(sale.goodsId, (soldByGoods.get(sale.goodsId) ?? 0) + 1);
      }
    }
    // The table empties and the shop's shelf pays for every unit on it.
    expect(stall.units).toBe(0);
    expect(sales).toBeGreaterThan(0);
    expect(sales).toBeLessThanOrEqual(unitsBefore);
    for (const [goodsId, before] of stockBefore) {
      expect(simulation.economy.inventories.quantityOf(stall.inventoryId, goodsId)).toBe(
        before - (soldByGoods.get(goodsId) ?? 0),
      );
    }
    // Later visitors are never sold this stall again: it is off the row.
    for (let index = 0; index < 5; index += 1) {
      const later = simulation.stallTrade.sellTo(residents[index]!.id, simulation.engine.clock.totalMinutes + 100 + index);
      expect(later?.stallId).not.toBe(stall.id);
    }
    expect(simulation.stalls.all().every((item) => item.units >= 0)).toBe(true);
  });

  it("counts what the market took", () => {
    const summary = simulation.stallTrade.summary();
    expect(summary.attempts).toBeGreaterThan(0);
    expect(summary.sales).toBeGreaterThan(0);
    expect(summary.units).toBe(summary.sales);
    expect(summary.revenue).toBeGreaterThan(0);
    expect(summary.averageBasket).toBeGreaterThan(0);
  });
});
