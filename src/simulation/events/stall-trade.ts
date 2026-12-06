import type { EconomyBusiness } from "../economy/business/business-types";
import type { GoodsCatalog } from "../economy/catalog/goods-catalog";
import type { InventoryManager } from "../economy/inventory/inventory-manager";
import type { PriceManager } from "../economy/market/price-manager";
import type { TransactionEngine } from "../economy/transactions/transaction-engine";
import { seededInt } from "../../core/random";
import type { MarketStall, MarketStallSystem } from "./stall-system";

/**
 * Stall sales, run through the ordinary shop plumbing.
 *
 * A customer who walked to the market buys one unit from the stall in front of
 * them: the money moves from the household account to the merchant account and
 * the goods leave that merchant's real inventory, exactly like a counter sale.
 * The stall's `units` is the pile on the table, so it shrinks with each sale and
 * the stall closes when the table is empty. Nothing here creates goods or money.
 */

export interface StallTradeDeps {
  catalog: GoodsCatalog;
  prices: PriceManager;
  inventories: InventoryManager;
  engine: TransactionEngine;
  stalls: MarketStallSystem;
  businessOf(businessId: string): EconomyBusiness | undefined;
  householdOfResident(residentId: string): string | undefined;
  householdAccountOf(householdId: string): string | undefined;
  householdInventoryOf(householdId: string): string | undefined;
  seed?: string;
}

export interface StallSale {
  stallId: string;
  eventId: string;
  businessId: string;
  goodsId: string;
  quantity: number;
  unitPrice: number;
  total: number;
  residentId: string;
  householdId: string;
  transactionId: string;
}

export interface StallTradeStats {
  attempts: number;
  sales: number;
  units: number;
  revenue: number;
  soldOut: number;
  noFunds: number;
  noStall: number;
}

/** One unit per visit: a market day is about many small purchases, not bulk. */
const UNITS_PER_SALE = 1;

export class StallTradeSystem {
  private readonly deps: StallTradeDeps;
  private readonly seed: string;
  private readonly counters: StallTradeStats = {
    attempts: 0,
    sales: 0,
    units: 0,
    revenue: 0,
    soldOut: 0,
    noFunds: 0,
    noStall: 0,
  };

  constructor(deps: StallTradeDeps) {
    this.deps = deps;
    this.seed = deps.seed ?? "stalls";
  }

  /**
   * A visitor buys something at the market. Returns the sale, or null when the
   * tables are bare, the household has no money, or the goods are gone from the
   * shop's shelf. The stalls are tried in a seeded rotation so a crowd spreads
   * over the row instead of queueing at the first awning.
   */
  sellTo(residentId: string, atMinute: number): StallSale | null {
    this.counters.attempts += 1;
    const householdId = this.deps.householdOfResident(residentId);
    if (!householdId) return null;
    const buyerAccountId = this.deps.householdAccountOf(householdId);
    if (!buyerAccountId) return null;
    const open = this.deps.stalls.all().filter((stall) => stall.isOpen && stall.units > 0);
    if (open.length === 0) {
      this.counters.noStall += 1;
      return null;
    }
    const start = seededInt(`${this.seed}:pick:${residentId}:${Math.floor(atMinute)}`, 0, open.length - 1);
    for (let step = 0; step < open.length; step += 1) {
      const stall = open[(start + step) % open.length]!;
      const sale = this.trySale(stall, residentId, householdId, buyerAccountId, atMinute);
      if (sale) return sale;
    }
    return null;
  }

  stats(): StallTradeStats {
    return { ...this.counters };
  }

  summary(): {
    attempts: number;
    sales: number;
    units: number;
    revenue: number;
    soldOut: number;
    noFunds: number;
    averageBasket: number;
  } {
    const { attempts, sales, units, revenue, soldOut, noFunds } = this.counters;
    return {
      attempts,
      sales,
      units,
      revenue,
      soldOut,
      noFunds,
      averageBasket: sales === 0 ? 0 : Math.round(revenue / sales),
    };
  }

  private trySale(
    stall: MarketStall,
    residentId: string,
    householdId: string,
    buyerAccountId: string,
    atMinute: number,
  ): StallSale | null {
    const lines = stall.goods.length > 0 ? stall.goods : [{ goodsId: stall.goodsId, units: stall.units, capacity: stall.capacity }];
    const start = seededInt(`${this.seed}:goods:${stall.id}:${residentId}:${Math.floor(atMinute)}`, 0, lines.length - 1);
    for (let step = 0; step < lines.length; step += 1) {
      const line = lines[(start + step) % lines.length]!;
      if (line.units <= 0) continue;
      const sale = this.trySaleLine(stall, line.goodsId, line, residentId, householdId, buyerAccountId, atMinute);
      if (sale) return sale;
    }
    this.counters.soldOut += 1;
    return null;
  }

  private trySaleLine(
    stall: MarketStall,
    goodsId: string,
    line: { units: number; capacity: number },
    residentId: string,
    householdId: string,
    buyerAccountId: string,
    atMinute: number,
  ): StallSale | null {
    const business = this.deps.businessOf(stall.businessId);
    const goods = this.deps.catalog.get(goodsId);
    if (!business || !goods) return null;
    const available = this.deps.inventories.availableOf(stall.inventoryId, goodsId);
    const quantity = Math.min(UNITS_PER_SALE, line.units, Math.floor(available));
    if (quantity <= 0) return null;
    const target = business.restockRules.find((rule) => rule.goodsId === goodsId)?.targetStock ?? 6;
    const state = this.deps.prices.stockState(available, target);
    const record = this.deps.inventories.get(stall.inventoryId);
    const averageCost = record?.items.get(goodsId)?.averageCost ?? 0;
    const unitPrice = this.deps.prices.priceFor({
      trade: business.trade,
      goodsId,
      costBasis: averageCost > 0 ? averageCost : (goods.wholesalePrice ?? 1),
      stockState: state,
    });
    const buyerInventoryId = this.deps.householdInventoryOf(householdId);
    const result = this.deps.engine.purchase({
      transactionId: `stall:${stall.id}:${goodsId}:${residentId}:${Math.floor(atMinute)}`,
      buyerId: residentId,
      sellerId: business.id,
      buyerAccountId,
      sellerAccountId: business.accountId,
      sellerInventoryId: stall.inventoryId,
      ...(goods.storable && buyerInventoryId ? { buyerInventoryId } : {}),
      goodsId,
      quantity,
      unitPrice,
      atMinute,
      description: `${householdId} 在${stall.name}买${goods.name}`,
      category: "sales",
    });
    if (!result.ok) {
      if (result.reason === "insufficient-funds" || result.reason === "unknown-account") {
        this.counters.noFunds += 1;
      } else if (result.reason === "insufficient-stock" || result.reason === "unknown-inventory") {
        this.counters.soldOut += 1;
      }
      return null;
    }
    line.units = Math.max(0, line.units - quantity);
    stall.units = Math.max(0, stall.units - quantity);
    this.counters.sales += 1;
    this.counters.units += quantity;
    this.counters.revenue += result.value.totalAmount;
    return {
      stallId: stall.id,
      eventId: stall.eventId,
      businessId: business.id,
      goodsId,
      quantity,
      unitPrice,
      total: result.value.totalAmount,
      residentId,
      householdId,
      transactionId: result.value.id,
    };
  }
}

/** True when a stall still has something on the table. */
export function stallHasStock(stall: MarketStall): boolean {
  return stall.isOpen && stall.units > 0;
}
