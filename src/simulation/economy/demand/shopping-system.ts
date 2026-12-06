import type { ActivityType } from "../../schedules/activity-types";
import type { AccountManager } from "../finance/account-manager";
import type { GoodsCatalog } from "../catalog/goods-catalog";
import type { GoodsCategory } from "../catalog/goods-types";
import type { InventoryManager } from "../inventory/inventory-manager";
import type { PriceManager } from "../market/price-manager";
import type { TransactionEngine } from "../transactions/transaction-engine";
import type { EconomyBusiness } from "../business/business-types";
import { householdNeeds } from "./household-needs";
import { chooseCandidate } from "./store-choice";
import {
  DEFAULT_DEMAND_WEIGHTS,
  type DemandSummary,
  type DemandWeights,
  type ShoppingIntent,
  type StoreCandidate,
} from "./demand-types";

export interface ShoppingTripRequest {
  residentId: string;
  targetLocationId: string;
  activity: ActivityType;
  targetMinuteOfDay: number;
  nowMinuteOfDay: number;
  atMinute: number;
}

/** The slice of PedestrianSystem the demand layer is allowed to touch. */
export interface ShoppingPedestrians {
  requestTrip(request: ShoppingTripRequest): { ok: boolean; reason?: string; travelSeconds?: number };
  navigationRuntime(residentId: string): { currentLocationId: string | null; navigationState: string } | undefined;
  walkCostBetween(fromLocationId: string, toLocationId: string): number | null;
}

export interface ShoppingDeps {
  catalog: GoodsCatalog;
  prices: PriceManager;
  accounts: AccountManager;
  inventories: InventoryManager;
  engine: TransactionEngine;
  pedestrians: ShoppingPedestrians;
  businesses: EconomyBusiness[];
  householdAccountOf(householdId: string): string | undefined;
  householdInventoryOf(householdId: string): string | undefined;
  /** Only residents without a scheduled duty run errands; owners stay behind their counters. */
  isFreeToShop?(residentId: string): boolean;
  /** Called after a sale so the errand runner can walk back to where the day expects them. */
  onSettled?(intent: ShoppingIntent): void;
  seed?: string;
  weights?: DemandWeights;
}

export interface HouseholdDemandInput {
  householdId: string;
  homeBuildingId: string;
  memberIds: string[];
  employedCount: number;
}

export interface PlanDemandInput {
  atMinute: number;
  minuteOfDay: number;
  dayIndex: number;
  households: HouseholdDemandInput[];
}

/** A resident who cannot leave within this window gives the errand up. */
export const INTENT_WAIT_MINUTES = 60;
/** How long a walker may be "on the way" past its expected arrival before the trip is dropped. */
export const TRIP_TIMEOUT_MINUTES = 40;
export const MAX_INTENTS_PER_HOUSEHOLD = 3;
export const BUDGET_HEADROOM = 1.25;
/** Settled intents are kept for the panels but trimmed so a week does not grow without bound. */
const MAX_RETAINED_INTENTS = 600;

/**
 * Turns household needs into real trips: pick a shop by price, walking
 * distance and stock, send a resident along the walk network, settle the sale
 * only when that resident is actually inside the shop.
 */
export class ShoppingSystem {
  private readonly deps: ShoppingDeps;
  private readonly baseWeights: DemandWeights;
  private weights: DemandWeights;
  private walkFactor = 1;
  private festivalWalk = 1;
  private intentBonus = 0;
  private festivalGoodsKey = "";
  private festivalNeedGoods: { goodsId: string; category: GoodsCategory }[] = [];
  private readonly seed: string;
  private readonly intents = new Map<string, ShoppingIntent>();
  private readonly preferred = new Map<string, Set<string>>();
  private sequence = 0;
  private readonly stats = {
    created: 0,
    completed: 0,
    cancelled: 0,
    unitsSold: 0,
    revenue: 0,
    walkMetres: 0,
    walkCount: 0,
    unserved: 0,
  };

  constructor(deps: ShoppingDeps) {
    this.deps = deps;
    this.baseWeights = deps.weights ?? DEFAULT_DEMAND_WEIGHTS;
    this.weights = this.baseWeights;
    this.seed = deps.seed ?? "economy";
  }

  /**
   * Rain makes people shop nearer home. Only the walk weight moves: the number
   * of needs and the money spent stay with the household, so a wet day shifts
   * where the shopping happens rather than inventing demand.
   */
  setWalkDistanceFactor(factor: number): void {
    const safe = Number.isFinite(factor) && factor > 0 ? factor : 1;
    if (safe === this.walkFactor) return;
    this.walkFactor = safe;
    this.applyWeights();
  }

  /**
   * A live market: people are already on the street, so a longer walk is worth it,
   * and each household gets one extra errand to run. The bonus buys goods through
   * the ordinary checkout, so the money and the stock stay conserved.
   */
  setFestivalEffect(effect: { walkFactor: number; intentBonus: number; goods?: readonly string[] }): void {
    const walk = Number.isFinite(effect.walkFactor) && effect.walkFactor > 0 ? effect.walkFactor : 1;
    const bonus = Number.isFinite(effect.intentBonus) ? Math.max(0, Math.round(effect.intentBonus)) : 0;
    const goods = [...new Set(effect.goods ?? [])]
      .filter((goodsId) => this.deps.catalog.has(goodsId))
      .sort();
    const goodsKey = goods.join(",");
    if (walk === this.festivalWalk && bonus === this.intentBonus && goodsKey === this.festivalGoodsKey) return;
    this.festivalWalk = walk;
    this.intentBonus = bonus;
    this.festivalGoodsKey = goodsKey;
    this.festivalNeedGoods = goods.map((goodsId) => ({ goodsId, category: this.deps.catalog.require(goodsId).category }));
    this.applyWeights();
  }

  /** Read-only view of the market overlay for tests and panels. */
  festivalEffect(): { walkFactor: number; intentBonus: number } {
    return { walkFactor: this.festivalWalk, intentBonus: this.intentBonus };
  }

  /** Seasonal goods a running festival puts on the household list. */
  festivalGoods(): readonly string[] {
    return this.festivalNeedGoods.map((good) => good.goodsId);
  }

  private applyWeights(): void {
    this.weights = {
      ...this.baseWeights,
      walk: this.baseWeights.walk * this.walkFactor * this.festivalWalk,
    };
  }

  /** Read-only view for tests and panels; the weights themselves stay private. */
  demandWeights(): DemandWeights {
    return { ...this.weights };
  }

  planDemand(input: PlanDemandInput): number {
    this.prune();
    const intentLimit = MAX_INTENTS_PER_HOUSEHOLD + this.intentBonus;
    let created = 0;
    for (const household of input.households) {
      const needs = householdNeeds({
        householdId: household.householdId,
        memberCount: household.memberIds.length,
        employedCount: household.employedCount,
        dayIndex: input.dayIndex,
        seed: this.seed,
        festivalGoods: this.festivalNeedGoods,
      });
      needs.sort((left, right) => right.priority - left.priority);
      let forHousehold = 0;
      for (const need of needs) {
        if (forHousehold >= intentLimit) break;
        if (this.hasOpenIntent(household.householdId, need.goodsId)) continue;
        const candidates = this.candidatesFor(need.goodsId, household.homeBuildingId, household.householdId);
        const best = chooseCandidate(candidates, this.weights);
        if (!best) {
          this.stats.unserved += 1;
          continue;
        }
        const residentId = this.pickResident(household);
        if (!residentId) {
          this.stats.unserved += 1;
          continue;
        }
        this.sequence += 1;
        const intent: ShoppingIntent = {
          id: `si-${String(this.sequence).padStart(5, "0")}`,
          residentId,
          householdId: household.householdId,
          goodsId: need.goodsId,
          quantity: need.quantity,
          budget: Math.max(1, Math.ceil(best.unitPrice * need.quantity * BUDGET_HEADROOM)),
          priority: need.priority,
          createdAt: input.atMinute,
          preferredBusinessIds: [],
          status: "created",
          businessId: best.businessId,
          walkMetres: best.distance,
        };
        this.intents.set(intent.id, intent);
        this.stats.created += 1;
        created += 1;
        forHousehold += 1;
        this.tryStart(intent, input.atMinute, input.minuteOfDay);
      }
    }
    return created;
  }

  /** Starts waiting intents, settles arrived shoppers and expires stuck trips. */
  advance(atMinute: number, minuteOfDay: number): void {
    for (const intent of this.intents.values()) {
      if (intent.status === "created") {
        if (atMinute - intent.createdAt > INTENT_WAIT_MINUTES) {
          this.cancel(intent, "no-traveller");
          continue;
        }
        this.tryStart(intent, atMinute, minuteOfDay);
        continue;
      }
      if (intent.status !== "travelling") continue;
      const business = intent.businessId ? this.businessOf(intent.businessId) : undefined;
      if (!business) {
        this.cancel(intent, "unknown-business");
        continue;
      }
      const runtime = this.deps.pedestrians.navigationRuntime(intent.residentId);
      if (runtime?.currentLocationId === business.buildingId) {
        this.settle(intent, business, atMinute);
        continue;
      }
      const arrival = intent.expectedArrivalMinute ?? intent.createdAt;
      if (atMinute > arrival + TRIP_TIMEOUT_MINUTES) this.cancel(intent, "trip-timeout");
    }
  }

  list(limit = 40): ShoppingIntent[] {
    return [...this.intents.values()].slice(-limit).map((intent) => ({ ...intent }));
  }

  of(id: string): ShoppingIntent | undefined {
    const intent = this.intents.get(id);
    return intent ? { ...intent } : undefined;
  }

  summary(): DemandSummary {
    const { completed, unitsSold, revenue, walkMetres, walkCount } = this.stats;
    return {
      created: this.stats.created,
      completed,
      cancelled: this.stats.cancelled,
      unitsSold,
      revenue,
      averageWalkMetres: walkCount === 0 ? 0 : Math.round((walkMetres / walkCount) * 10) / 10,
      averageBasket: completed === 0 ? 0 : Math.round(revenue / completed),
    };
  }

  statsSnapshot() {
    return { ...this.stats };
  }

  private tryStart(intent: ShoppingIntent, atMinute: number, minuteOfDay: number): void {
    if (intent.status !== "created" || !intent.businessId) return;
    const business = this.businessOf(intent.businessId);
    if (!business) {
      this.cancel(intent, "unknown-business");
      return;
    }
    const trip = this.deps.pedestrians.requestTrip({
      residentId: intent.residentId,
      targetLocationId: business.buildingId,
      activity: "shopping",
      targetMinuteOfDay: minuteOfDay,
      nowMinuteOfDay: minuteOfDay,
      atMinute,
    });
    if (!trip.ok) return;
    intent.status = "travelling";
    intent.travellerId = intent.residentId;
    intent.expectedArrivalMinute = atMinute + (trip.travelSeconds ?? 0) / 60;
  }

  private settle(intent: ShoppingIntent, business: EconomyBusiness, atMinute: number): void {
    const goods = this.deps.catalog.get(intent.goodsId);
    if (!goods) {
      this.cancel(intent, "unknown-good");
      return;
    }
    const buyerAccountId = this.deps.householdAccountOf(intent.householdId);
    if (!buyerAccountId) {
      this.cancel(intent, "no-account");
      return;
    }
    const available = this.deps.inventories.availableOf(business.inventoryId, intent.goodsId);
    const state = this.deps.prices.stockState(available, this.targetStockOf(business, intent.goodsId));
    const unitPrice = this.deps.prices.priceFor({
      trade: business.trade,
      goodsId: intent.goodsId,
      costBasis: this.costBasisOf(business, intent.goodsId),
      stockState: state,
    });
    const affordable = Math.floor(intent.budget / unitPrice);
    const stockLimit = goods.storable ? available : intent.quantity;
    const quantity = Math.max(0, Math.min(intent.quantity, stockLimit, affordable));
    if (quantity <= 0) {
      this.cancel(intent, affordable <= 0 ? "insufficient-funds" : "insufficient-stock");
      return;
    }
    const result = this.deps.engine.purchase({
      transactionId: `shop:${intent.id}`,
      buyerId: intent.residentId,
      sellerId: business.id,
      buyerAccountId,
      sellerAccountId: business.accountId,
      sellerInventoryId: business.inventoryId,
      // A service (a meal, a pot of tea, a bed) leaves no goods behind, so the household stores nothing.
      ...(goods.storable ? { buyerInventoryId: this.deps.householdInventoryOf(intent.householdId) } : {}),
      goodsId: intent.goodsId,
      quantity,
      unitPrice,
      atMinute,
      description: `${intent.householdId} 采买 ${goods.name}`,
      category: "sales",
    });
    if (!result.ok) {
      this.cancel(intent, result.reason);
      return;
    }
    intent.status = "completed";
    intent.transactionId = result.value.id;
    intent.spent = result.value.totalAmount;
    intent.units = quantity;
    this.stats.completed += 1;
    this.stats.unitsSold += quantity;
    this.stats.revenue += result.value.totalAmount;
    if (intent.walkMetres !== undefined) {
      this.stats.walkMetres += intent.walkMetres;
      this.stats.walkCount += 1;
    }
    const set = this.preferred.get(intent.householdId) ?? new Set<string>();
    set.add(business.id);
    this.preferred.set(intent.householdId, set);
    this.deps.onSettled?.(intent);
  }

  private cancel(intent: ShoppingIntent, reason: string): void {
    if (intent.status === "cancelled" || intent.status === "completed") return;
    intent.status = "cancelled";
    intent.failureReason = reason;
    this.stats.cancelled += 1;
  }

  private candidatesFor(goodsId: string, homeBuildingId: string, householdId: string): StoreCandidate[] {
    const goods = this.deps.catalog.get(goodsId);
    if (!goods) return [];
    const known = this.preferred.get(householdId);
    const candidates: StoreCandidate[] = [];
    for (const business of this.deps.businesses) {
      // Wholesalers supply shops through purchase orders; they do not serve walk-in customers.
      if (business.wholesale) continue;
      if (business.operatingState !== "open") continue;
      if (!business.productIds.includes(goodsId)) continue;
      const available = this.deps.inventories.availableOf(business.inventoryId, goodsId);
      const madeToOrder = !goods.storable;
      if (available <= 0 && !madeToOrder) continue;
      const distance = this.deps.pedestrians.walkCostBetween(homeBuildingId, business.buildingId);
      if (distance === null) continue;
      const state = this.deps.prices.stockState(available, this.targetStockOf(business, goodsId));
      const unitPrice = this.deps.prices.priceFor({
        trade: business.trade,
        goodsId,
        costBasis: this.costBasisOf(business, goodsId),
        stockState: state,
      });
      candidates.push({
        businessId: business.id,
        distance,
        unitPrice,
        available,
        madeToOrder,
        preferred: known?.has(business.id) ?? false,
      });
    }
    return candidates;
  }

  private pickResident(household: HouseholdDemandInput): string | undefined {
    const sorted = [...household.memberIds].sort();
    if (sorted.length === 0) return undefined;
    const busy = new Set<string>();
    for (const intent of this.intents.values()) {
      if (intent.status === "created" || intent.status === "travelling") busy.add(intent.residentId);
    }
    const free = this.deps.isFreeToShop;
    const eligible = sorted.filter((residentId) => !busy.has(residentId) && (!free || free(residentId)));
    return eligible[0];
  }

  /**
   * True while this resident still owes the household a shopping trip. An event
   * roster keeps its hands off them: pulling a shopper to a festival would strand
   * the errand and cancel a need the household really had.
   */
  hasOpenIntentFor(residentId: string): boolean {
    for (const intent of this.intents.values()) {
      if (intent.residentId !== residentId) continue;
      if (intent.status === "created" || intent.status === "travelling") return true;
    }
    return false;
  }

  private hasOpenIntent(householdId: string, goodsId: string): boolean {
    for (const intent of this.intents.values()) {
      if (intent.householdId !== householdId || intent.goodsId !== goodsId) continue;
      if (intent.status === "created" || intent.status === "travelling") return true;
    }
    return false;
  }

  /** Drops the oldest settled intents once the ledger grows past its window. */
  private prune(): void {
    if (this.intents.size <= MAX_RETAINED_INTENTS) return;
    for (const [id, intent] of this.intents) {
      if (this.intents.size <= MAX_RETAINED_INTENTS) return;
      if (intent.status === "completed" || intent.status === "cancelled") this.intents.delete(id);
    }
  }

  private businessOf(businessId: string): EconomyBusiness | undefined {
    return this.deps.businesses.find((business) => business.id === businessId);
  }

  private targetStockOf(business: EconomyBusiness, goodsId: string): number {
    const rule = business.restockRules.find((entry) => entry.goodsId === goodsId);
    return rule?.targetStock ?? 6;
  }

  private costBasisOf(business: EconomyBusiness, goodsId: string): number {
    const record = this.deps.inventories.get(business.inventoryId);
    const item = record?.items.get(goodsId);
    if (item && item.averageCost > 0) return item.averageCost;
    return this.deps.catalog.get(goodsId)?.wholesalePrice ?? 1;
  }
}
