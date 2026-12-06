import { GOODS } from "../../data/economy/goods";
import { RECIPES } from "../../data/economy/recipes";
import { TRADE_LABELS } from "../../data/economy/business-presets";
import type { TownWorld } from "../../world/types";
import type { TownSimulationWorld } from "../population-world";
import type { Household } from "../households/household-types";
import type { ActivityType } from "../schedules/activity-types";
import type { ScheduleEntry } from "../schedules/schedule-types";
import type { PedestrianSystem } from "../pedestrians/pedestrian-system";
import type { TransportRuntime } from "../transport-runtime";
import { GoodsCatalog } from "./catalog/goods-catalog";
import { InventoryManager } from "./inventory/inventory-manager";
import { storageLoadOf } from "./inventory/storage-capacity";
import { LedgerManager } from "./finance/ledger-manager";
import { AccountManager } from "./finance/account-manager";
import { RecipeBook } from "./production/recipe-manager";
import { ProductionEngine } from "./production/production-engine";
import { PriceManager } from "./market/price-manager";
import { buildOffers } from "./market/product-offers";
import type { MarketPriceRow } from "./market/market-types";
import { buildEconomyBusinesses } from "./business/business-generator";
import { updateOperatingStates } from "./business/business-operations";
import { staffOnDuty, staffingLevel } from "./business/business-staff";
import type { EconomyBusiness } from "./business/business-types";
import { TransactionEngine } from "./transactions/transaction-engine";
import { ShoppingSystem, type HouseholdDemandInput } from "./demand/shopping-system";
import { SupplierRegistry } from "./procurement/supplier-registry";
import { ProcurementSystem } from "./procurement/procurement-system";
import { ExternalSupplySystem } from "./procurement/external-supply";
import { EconomyEventLog } from "./economy-events";
import type {
  EconomyBusinessRow,
  EconomyInventoryRow,
  EconomySnapshot,
  EconomyStockAlerts,
  EconomySummary,
} from "./economy-types";
import { weatherEffects } from "../weather/weather-effects";
import type { WeatherState } from "../weather/weather-types";

const MINUTES_PER_DAY = 1440;
const DEFAULT_OPERATOR_BALANCE = 500_000;
const DEFAULT_HOUSEHOLD_CASH = 900;
const HOUSEHOLD_CAPACITY_UNITS = 140;
const HOUSEHOLD_CAPACITY_KG = 320;
const OPERATING_INTERVAL_MINUTES = 5;
const DEMAND_INTERVAL_MINUTES = 20;
const RESTOCK_INTERVAL_MINUTES = 30;
const PRODUCTION_INTERVAL_MINUTES = 30;
/** How far a shop without its own yard may send carts to a shared one, in metres. */
const SHARED_YARD_RADIUS = 90;
/** Wages land once a day so households can keep buying what the shops sell. */
const PAYROLL_MINUTE = 360;
const DAILY_HOUSEHOLD_STIPEND = 120;
const DAILY_WAGE_PER_WORKER = 40;
/** Cash a shop keeps before it pays its owners; a simulation parameter, not a rule of Song finance. */
const BUSINESS_FLOAT = 600;
const DIVIDEND_SHARE = 0.3;
/** Errands only interrupt a resident who has nothing scheduled to do. */
const ERRAND_ACTIVITIES: ReadonlySet<ActivityType> = new Set<ActivityType>(["waking", "resting", "idle", "family_time", "socializing"]);

export interface EconomyRuntimeOptions {
  seed?: string;
  operatorBalance?: number;
  householdCash?: number;
  initialStockFactor?: number;
}

/** What the simulation engine and the UI panels are allowed to see. */
export interface EconomySource {
  advance(simMinutes: number, minute: number): void;
  /** Sky the shops are trading under; optional so fakes stay small. */
  setWeather?(state: WeatherState | null): void;
  /** Market day overlay: shifts where people shop and adds one errand. */
  setFestivalEffect?(effect: { walkFactor: number; intentBonus: number; goods?: readonly string[] }): void;
  summary(): EconomySummary;
  snapshot(): EconomySnapshot;
  businessRows(): EconomyBusinessRow[];
  /** Cheap shortage readout used by the ecology layer; no stock totals. */
  stockAlerts?(): EconomyStockAlerts;
}

export interface EconomyRuntimeDeps {
  town: TownWorld;
  world: TownSimulationWorld;
  transport: TransportRuntime;
  pedestrians: PedestrianSystem;
  options?: EconomyRuntimeOptions;
}

/**
 * The commercial layer: goods, stock, money, prices, production and purchase
 * orders. It reads resident positions from stage 4 and moves cargo through the
 * stage-5 dispatcher; it never touches Three.js and never invents stock or cash.
 */
export class EconomyRuntime {
  readonly catalog: GoodsCatalog;
  readonly recipes: RecipeBook;
  readonly inventories: InventoryManager;
  readonly ledger: LedgerManager;
  readonly accounts: AccountManager;
  readonly prices: PriceManager;
  readonly businesses: EconomyBusiness[];
  readonly operatorAccountId: string;
  readonly transactions: TransactionEngine;
  readonly shopping: ShoppingSystem;
  readonly production: ProductionEngine;
  readonly procurement: ProcurementSystem;
  readonly externalSupply: ExternalSupplySystem;
  readonly suppliers: SupplierRegistry;
  readonly events = new EconomyEventLog();
  private readonly town: TownWorld;
  private readonly transport: TransportRuntime;
  private readonly pedestrians: PedestrianSystem;
  private readonly households: Household[];
  private readonly householdInputs: HouseholdDemandInput[];
  private readonly householdAccounts = new Map<string, string>();
  private readonly householdInventories = new Map<string, string>();
  private readonly employedByHousehold = new Map<string, number>();
  private payrollDay = 0;
  private readonly householdOfResident = new Map<string, string>();
  private readonly homeByResident = new Map<string, string>();
  private readonly scheduleByResident = new Map<string, ScheduleEntry[]>();
  private readonly facilityByOwner = new Map<string, string>();
  private readonly presence = { isAt: (residentId: string, buildingId: string): boolean => this.isResidentAt(residentId, buildingId) };
  private offers: ReturnType<typeof buildOffers> = [];
  private minute = 0;
  private pendingMinutes = 0;
  private clockStarted = false;
  private operatingClock = 0;
  private demandClock = 0;
  private restockClock = 0;
  private productionClock = 0;
  private readonly stateOfBusiness = new Map<string, string>();
  private readonly eventCounts = { sales: 0, deliveries: 0, orders: 0, productions: 0, wages: 0 };

  constructor(deps: EconomyRuntimeDeps) {
    const options = deps.options ?? {};
    this.town = deps.town;
    this.transport = deps.transport;
    this.pedestrians = deps.pedestrians;
    this.households = deps.world.households;
    this.catalog = new GoodsCatalog(GOODS);
    this.recipes = new RecipeBook(RECIPES);
    this.inventories = new InventoryManager(this.catalog);
    this.ledger = new LedgerManager();
    this.accounts = new AccountManager(this.ledger);
    this.prices = new PriceManager(this.catalog);

    const operator = this.accounts.open({
      ownerId: "operator",
      ownerType: "operator",
      balance: options.operatorBalance ?? DEFAULT_OPERATOR_BALANCE,
    });
    this.operatorAccountId = operator.id;

    for (const facility of this.transport.ports.facilities) {
      if (facility.kind === "dock" && this.facilityByOwner.has(facility.ownerId)) continue;
      this.facilityByOwner.set(facility.ownerId, facility.id);
    }

    const loadingZoneByOwner = new Map<string, string>();
    for (const zone of this.transport.transport.network.loadingZones) loadingZoneByOwner.set(zone.ownerId, zone.id);

    const built = buildEconomyBusinesses({
      town: deps.town,
      world: deps.world,
      catalog: this.catalog,
      recipes: this.recipes,
      inventories: this.inventories,
      accounts: this.accounts,
      operatorAccountId: this.operatorAccountId,
      atMinute: 0,
      loadingZoneByOwner,
      // Shops open below their safety line so the first hour already needs carts.
      initialStockFactor: options.initialStockFactor ?? 0.3,
    });
    this.businesses = built.businesses;
    this.mapSharedYards();

    const cash = options.householdCash ?? DEFAULT_HOUSEHOLD_CASH;
    for (const household of this.households) {
      const account = this.accounts.open({ ownerId: household.id, ownerType: "household" });
      this.householdAccounts.set(household.id, account.id);
      this.accounts.transfer({
        fromAccountId: this.operatorAccountId,
        toAccountId: account.id,
        amount: cash,
        category: "wages",
        transactionId: "opening:wage:" + household.id,
        atMinute: 0,
        description: "开局月钱 " + household.name,
      });
      const inventory = this.inventories.create({
        id: "inv:household:" + household.id,
        ownerId: household.id,
        locationId: household.homeBuildingId,
        capacityUnits: HOUSEHOLD_CAPACITY_UNITS,
        capacityKg: HOUSEHOLD_CAPACITY_KG,
      });
      this.householdInventories.set(household.id, inventory.id);
    }

    const employerOf = new Map<string, boolean>();
    for (const resident of deps.world.residents) {
      employerOf.set(resident.id, resident.workplaceId !== undefined);
      this.homeByResident.set(resident.id, resident.homeBuildingId);
      if (resident.householdId) this.householdOfResident.set(resident.id, resident.householdId);
    }
    for (const schedule of deps.world.schedules) this.scheduleByResident.set(schedule.residentId, schedule.entries);
    for (const household of this.households) {
      this.employedByHousehold.set(
        household.id,
        household.members.filter((member) => employerOf.get(member.residentId) === true).length,
      );
    }
    this.householdInputs = this.households.map((household) => ({
      householdId: household.id,
      homeBuildingId: household.homeBuildingId,
      memberIds: household.members.map((member) => member.residentId),
      employedCount: household.members.filter((member) => employerOf.get(member.residentId) === true).length,
    }));

    this.suppliers = new SupplierRegistry(this.businesses, this.inventories, this.prices, this.catalog);
    this.transactions = new TransactionEngine({
      catalog: this.catalog,
      inventories: this.inventories,
      accounts: this.accounts,
      ledger: this.ledger,
    });
    this.shopping = new ShoppingSystem({
      catalog: this.catalog,
      prices: this.prices,
      accounts: this.accounts,
      inventories: this.inventories,
      engine: this.transactions,
      pedestrians: this.pedestrians,
      businesses: this.businesses,
      householdAccountOf: (householdId) => this.householdAccounts.get(householdId),
      householdInventoryOf: (householdId) => this.householdInventories.get(householdId),
      isFreeToShop: (residentId) => this.isFreeToShop(residentId),
      onSettled: (intent) => this.returnToSchedule(intent.residentId),
      seed: options.seed ?? deps.town.config.seed,
    });
    this.production = new ProductionEngine({ catalog: this.catalog, recipes: this.recipes, inventories: this.inventories });
    this.procurement = new ProcurementSystem({
      businesses: this.businesses,
      suppliers: this.suppliers,
      inventories: this.inventories,
      accounts: this.accounts,
      catalog: this.catalog,
      dispatcher: {
        enqueueRestock: (input) => this.transport.logistics.enqueueRestock(input),
      },
      facilityIdFor: (buildingId) => this.facilityByOwner.get(buildingId),
    });
    this.externalSupply = new ExternalSupplySystem({
      warehouses: this.businesses.filter((business) => business.wholesale),
      inventories: this.inventories,
      accounts: this.accounts,
      catalog: this.catalog,
      dispatcher: { enqueueRestock: (input) => this.transport.logistics.enqueueRestock(input) },
      facilityIdFor: (buildingId) => this.facilityByOwner.get(buildingId),
      dockFacilityIds: this.transport.ports.facilities.filter((facility) => facility.kind === "dock").map((facility) => facility.id),
      operatorAccountId: this.operatorAccountId,
    });
    this.transport.logistics.onDelivery((task, cargo) => this.handleDelivery(task.finishedAt ?? this.minute, cargo.id));

    this.refreshStates(0);
  }

  /**
   * Economy bookkeeping runs on whole simulated minutes. Callers may hand over
   * fractional slices (a 10 s render frame is 1/6 of a minute), so the fraction
   * is banked here: the trade, wage and demand clocks then land on the same
   * minutes whether the city is played or fast-forwarded.
   */
  setWeather(state: WeatherState | null): void {
    this.shopping.setWalkDistanceFactor(weatherEffects(state).walkDistanceWeight);
  }

  /** Market day overlay; the totals still come from the ordinary checkout. */
  setFestivalEffect(effect: { walkFactor: number; intentBonus: number; goods?: readonly string[] }): void {
    this.shopping.setFestivalEffect(effect);
  }

  /**
   * How bare the shelves are, in one pass over the restock rules. Used by the
   * ecology layer to decide whether a supply convoy is worth sending; it reports
   * counts only and never touches stock or money.
   */
  stockAlerts(): EconomyStockAlerts {
    let outOfStock = 0;
    let lowStock = 0;
    for (const business of this.businesses) {
      let bare = false;
      let low = false;
      for (const rule of business.restockRules) {
        const available = this.inventories.availableOf(business.inventoryId, rule.goodsId);
        if (available <= 0) {
          bare = true;
          low = true;
          break;
        }
        if (available <= rule.safetyStock) low = true;
      }
      if (bare) outOfStock += 1;
      else if (low) lowStock += 1;
    }
    return { minute: this.minute, businesses: this.businesses.length, outOfStock, lowStock };
  }

  advance(simMinutes: number, minute: number): void {
    if (simMinutes <= 0) return;
    if (!this.clockStarted) {
      this.clockStarted = true;
      this.minute = Math.round(minute - simMinutes);
    }
    this.pendingMinutes += simMinutes;
    let whole = Math.floor(this.pendingMinutes + 1e-9);
    this.pendingMinutes -= whole;
    while (whole > 0) {
      this.step(this.minute + 1);
      whole -= 1;
    }
  }

  summary(): EconomySummary {
    const minuteOfDay = wrapMinute(this.minute);
    const stock = this.stockTotals();
    let open = 0;
    let closed = 0;
    let outOfStock = 0;
    for (const business of this.businesses) {
      if (business.operatingState === "open") open += 1;
      else if (business.operatingState === "out_of_stock") outOfStock += 1;
      else if (business.operatingState === "closed") closed += 1;
    }
    const trade = this.transactions.summary();
    return {
      minute: this.minute,
      minuteOfDay,
      dayIndex: Math.floor(this.minute / MINUTES_PER_DAY) + 1,
      businesses: this.businesses.length,
      openBusinesses: open,
      closedBusinesses: closed,
      outOfStockBusinesses: outOfStock,
      goodsKinds: this.catalog.size(),
      stockUnits: stock.units,
      stockValue: stock.value,
      transactions: {
        attempts: trade.attempts,
        completed: trade.completed,
        failed: trade.failed,
        unitsSold: trade.unitsSold,
        revenue: trade.revenue,
        spend: trade.spend,
      },
      demand: this.shopping.summary(),
      production: this.production.summary(),
      procurement: this.procurement.summary(),
      supply: this.externalSupply.summary(),
      households: this.households.length,
      moneySupply: this.accounts.totalMoney(),
      operatorBalance: this.accounts.balanceOf(this.operatorAccountId),
      eventCount: this.events.count(),
    };
  }

  snapshot(): EconomySnapshot {
    const buildingOf = new Map(this.businesses.map((business) => [business.id, business.buildingId] as const));
    const orders = this.procurement
      .open()
      .filter((order) => order.status === "approved" || order.status === "dispatched")
      .map((order) => ({
        id: order.id,
        supplierBuildingId: buildingOf.get(order.supplierId) ?? "",
        buyerBuildingId: buildingOf.get(order.buyerBusinessId) ?? "",
        goodsId: order.goodsId,
        quantity: order.quantity,
        status: order.status,
      }));
    const customers = this.shopping
      .list(120)
      .filter((intent) => intent.status === "created" || intent.status === "travelling")
      .map((intent) => ({
        businessId: intent.businessId ?? "",
        goodsId: intent.goodsId,
        quantity: intent.quantity,
        status: intent.status,
      }));
    const crafts = this.production.active().map((order) => ({
      businessId: order.businessId,
      goodsId: this.recipes.get(order.recipeId)?.outputGoodsId ?? order.recipeId,
      quantity: order.outputQuantity,
    }));
    return {
      summary: this.summary(),
      businesses: this.businessRows(),
      inventories: this.inventoryRows(),
      market: this.marketRows(),
      ledger: this.ledger.totals(),
      orders,
      customers,
      crafts,
    };
  }

  businessRows(): EconomyBusinessRow[] {
    const stats = this.transactions.statsOf();
    return this.businesses.map((business) => ({
      id: business.id,
      name: business.name,
      trade: business.trade,
      tradeLabel: TRADE_LABELS[business.trade] ?? business.trade,
      buildingId: business.buildingId,
      operatingState: business.operatingState,
      staff: business.ownerResidentIds.length + business.staffResidentIds.length,
      presentStaff: staffingLevel(business, this.presence),
      stockUnits: this.inventories.unitsOf(business.inventoryId),
      accountBalance: this.accounts.balanceOf(business.accountId),
      revenue: stats.revenueOf(business.id),
      unitsSold: stats.unitsSoldBy(business.id),
      offerCount: this.offers.filter((offer) => offer.businessId === business.id).length,
    }));
  }

  inventoryRows(): EconomyInventoryRow[] {
    return this.inventories.records().map((record) => {
      const load = storageLoadOf(record, this.catalog);
      return {
        id: record.id,
        ownerId: record.ownerId,
        locationId: record.locationId,
        units: load.units,
        weightKg: Math.round(load.weightKg * 100) / 100,
        capacityUnits: Number.isFinite(record.capacityUnits) ? record.capacityUnits : 0,
        capacityKg: Number.isFinite(record.capacityKg) ? record.capacityKg : 0,
        lines: record.items.size,
      };
    });
  }

  marketRows(): MarketPriceRow[] {
    const intents = this.shopping.list(200);
    const rows: MarketPriceRow[] = [];
    for (const goodsId of this.catalog.ids()) {
      const good = this.catalog.require(goodsId);
      const offers = this.offers.filter((offer) => offer.goodsId === goodsId);
      const prices = offers.map((offer) => offer.unitPrice);
      const totalStock = this.businesses.reduce(
        (sum, business) => sum + (business.productIds.includes(goodsId) ? this.inventories.availableOf(business.inventoryId, goodsId) : 0),
        0,
      );
      const demandScore = intents.filter(
        (intent) => intent.goodsId === goodsId && intent.status !== "completed" && intent.status !== "cancelled",
      ).length;
      rows.push({
        goodsId,
        name: good.name,
        category: good.category,
        unit: good.unit,
        lowestPrice: prices.length > 0 ? Math.min(...prices) : good.wholesalePrice,
        highestPrice: prices.length > 0 ? Math.max(...prices) : good.wholesalePrice,
        totalStock,
        state: this.prices.stockState(totalStock, 12),
        demandScore,
      });
    }
    return rows;
  }

  /** Which household a resident belongs to; used when a stall takes money at the counter. */
  householdOf(residentId: string): string | undefined {
    return this.householdOfResident.get(residentId);
  }

  /** The money a household buys with; sales must move real cash, not vouchers. */
  accountOfHousehold(householdId: string): string | undefined {
    return this.householdAccounts.get(householdId);
  }

  inventoryOfHousehold(householdId: string): string | undefined {
    return this.householdInventories.get(householdId);
  }

  businessById(id: string): EconomyBusiness | undefined {
    return this.businesses.find((business) => business.id === id);
  }

  offersOf(businessId: string) {
    return this.offers.filter((offer) => offer.businessId === businessId).map((offer) => ({ ...offer }));
  }

  facilityIdFor(buildingId: string): string | undefined {
    return this.facilityByOwner.get(buildingId);
  }

  private step(minute: number): void {
    this.minute = minute;
    const minuteOfDay = wrapMinute(minute);

    this.operatingClock += 1;
    if (this.operatingClock >= OPERATING_INTERVAL_MINUTES) {
      this.operatingClock = 0;
      this.refreshStates(minuteOfDay);
    }

    this.shopping.advance(minute, minuteOfDay);
    this.production.advance(minute);
    this.payWages(minute, minuteOfDay);

    this.demandClock += 1;
    if (this.demandClock >= DEMAND_INTERVAL_MINUTES) {
      this.demandClock = 0;
      this.shopping.planDemand({
        atMinute: minute,
        minuteOfDay,
        dayIndex: Math.floor(minute / MINUTES_PER_DAY) + 1,
        households: this.householdInputs,
      });
    }

    this.restockClock += 1;
    if (this.restockClock >= RESTOCK_INTERVAL_MINUTES) {
      this.restockClock = 0;
      const raised = this.procurement.plan(minute);
      if (raised.length > 0) this.eventCounts.orders += raised.length;
      // Warehouses top up from river shipments so the shops upstairs have suppliers.
      this.externalSupply.plan(minute);
    }

    this.productionClock += 1;
    if (this.productionClock >= PRODUCTION_INTERVAL_MINUTES) {
      this.productionClock = 0;
      this.runProduction(minute);
    }

    this.drainEventCounters(minute);
  }

  /** Daily wages from the city's money issuer, the only source of new cash. */
  private payWages(minute: number, minuteOfDay: number): void {
    const day = Math.floor(minute / MINUTES_PER_DAY) + 1;
    if (day === this.payrollDay || minuteOfDay < PAYROLL_MINUTE) return;
    this.payrollDay = day;
    for (const household of this.households) {
      const workers = this.employedByHousehold.get(household.id) ?? 0;
      const accountId = this.householdAccounts.get(household.id);
      if (accountId === undefined) continue;
      const amount = DAILY_HOUSEHOLD_STIPEND + workers * DAILY_WAGE_PER_WORKER;
      const paid = this.accounts.transfer({
        fromAccountId: this.operatorAccountId,
        toAccountId: accountId,
        amount,
        category: "wages",
        transactionId: `wage:${day}:${household.id}`,
        atMinute: minute,
        description: `第${day}日工钱 ${household.name}`,
      });
      if (paid.ok) this.eventCounts.wages += amount;
    }
    this.payDividends(day, minute);
  }

  /** Shop profits go back to the households that own them, so the money circulates. */
  private payDividends(day: number, minute: number): void {
    for (const business of this.businesses) {
      const balance = this.accounts.balanceOf(business.accountId);
      const surplus = Math.floor((balance - BUSINESS_FLOAT) * DIVIDEND_SHARE);
      if (surplus < 10) continue;
      const owners = business.ownerResidentIds
        .map((residentId) => this.householdOfResident.get(residentId))
        .filter((householdId): householdId is string => householdId !== undefined);
      const targets = [...new Set(owners)];
      const accounts = targets
        .map((householdId) => this.householdAccounts.get(householdId))
        .filter((accountId): accountId is string => accountId !== undefined);
      if (accounts.length === 0) continue;
      const share = Math.floor(surplus / accounts.length);
      if (share < 10) continue;
      accounts.forEach((accountId, index) => {
        const paid = this.accounts.transfer({
          fromAccountId: business.accountId,
          toAccountId: accountId,
          amount: share,
          category: "wages",
          transactionId: `dividend:${day}:${business.id}:${index}`,
          atMinute: minute,
          description: `${business.name} 红利`,
        });
        if (paid.ok) this.eventCounts.wages += share;
      });
    }
  }

  private refreshStates(minuteOfDay: number): void {
    updateOperatingStates(this.businesses, (business) => ({
      minuteOfDay,
      presence: this.presence,
      stockOf: (goodsId) => this.inventories.availableOf(business.inventoryId, goodsId),
      canProduce: (goodsId) => this.canProduce(business, goodsId),
    }));
    for (const business of this.businesses) {
      const previous = this.stateOfBusiness.get(business.id);
      if (previous === business.operatingState) continue;
      this.stateOfBusiness.set(business.id, business.operatingState);
      this.events.push("business-state", this.minute, business.id, { state: business.operatingState });
      if (business.operatingState === "out_of_stock") {
        this.events.push("stock-out", this.minute, business.id, { name: business.name });
      }
    }
    this.offers = this.businesses.flatMap((business) =>
      buildOffers(business, this.catalog, this.prices, {
        stockOf: (goodsId) => this.inventories.availableOf(business.inventoryId, goodsId),
        costOf: (goodsId) => this.averageCostOf(business.inventoryId, goodsId),
        canProduce: (goodsId) => this.canProduce(business, goodsId),
        stockStateOf: (goodsId) => {
          const rule = business.restockRules.find((entry) => entry.goodsId === goodsId);
          return this.prices.stockState(
            this.inventories.availableOf(business.inventoryId, goodsId),
            rule?.targetStock ?? 6,
          );
        },
        trading: business.operatingState === "open",
      }),
    );
  }

  private runProduction(minute: number): void {
    for (const business of this.businesses) {
      if (business.recipeIds.length === 0) continue;
      if (business.operatingState !== "open") continue;
      if (!staffOnDuty(business, this.presence)) continue;
      for (const recipeId of business.recipeIds) {
        const recipe = this.recipes.get(recipeId);
        if (!recipe) continue;
        const good = this.catalog.get(recipe.outputGoodsId);
        // Dishes and tea are cooked to order; only durable goods go on the shelf.
        if (!good || !good.storable) continue;
        // A workshop makes goods to replenish its shelf, not to fill a warehouse nobody ordered from.
        const target =
          business.restockRules.find((rule) => rule.goodsId === recipe.outputGoodsId)?.targetStock ??
          recipe.outputQuantity;
        if (this.inventories.availableOf(business.inventoryId, recipe.outputGoodsId) >= target) continue;
        const stocked = recipe.inputGoods.every(
          (input) => this.inventories.availableOf(business.inventoryId, input.goodsId) >= input.quantity,
        );
        if (!stocked) continue;
        const started = this.production.start({
          business,
          recipeId,
          quantity: recipe.outputQuantity,
          atMinute: minute,
          workerOnDuty: true,
        });
        if (started.ok) {
          this.events.push("production", minute, business.id, { recipeId, output: recipe.outputGoodsId });
          break;
        }
      }
    }
  }

  private drainEventCounters(minute: number): void {
    const trade = this.transactions.summary();
    if (trade.completed > this.eventCounts.sales) {
      const delta = trade.completed - this.eventCounts.sales;
      this.eventCounts.sales = trade.completed;
      this.events.push("sale", minute, "market", { trades: delta, revenue: trade.revenue });
    }
    const production = this.production.summary();
    if (production.completed > this.eventCounts.productions) {
      this.eventCounts.productions = production.completed;
      this.events.push("production", minute, "workshop", { orders: production.completed });
    }
  }

  private handleDelivery(minute: number, cargoId: string): void {
    const supply = this.externalSupply.findByCargoId(cargoId);
    if (supply) {
      const received = this.externalSupply.receive(supply.id, minute);
      if (!received.ok) return;
      this.eventCounts.deliveries += 1;
      this.events.push("delivery", minute, supply.id, { goodsId: supply.goodsId, quantity: supply.quantity, source: "river" });
      return;
    }
    const order = this.procurement.findByCargoId(cargoId);
    if (!order) return;
    const received = this.procurement.receive(order.id, minute);
    if (!received.ok) return;
    this.eventCounts.deliveries += 1;
    this.events.push("delivery", minute, order.id, { goodsId: order.goodsId, quantity: order.quantity, source: "warehouse" });
  }

  /**
   * Not every shop has a yard of its own; those get goods dropped at the nearest
   * street yard, which is how a cart would actually serve a stall in an alley.
   */
  private mapSharedYards(): void {
    const zones = this.transport.transport.network.loadingZones;
    const facilities = new Set(this.transport.ports.facilities.map((facility) => facility.id));
    const buildingById = new Map(this.town.buildings.map((building) => [building.id, building]));
    for (const business of this.businesses) {
      if (this.facilityByOwner.has(business.buildingId)) continue;
      const building = buildingById.get(business.buildingId);
      if (!building) continue;
      let bestId: string | undefined;
      let bestDistance = Number.POSITIVE_INFINITY;
      for (const zone of zones) {
        const facilityId = "port-" + zone.ownerId;
        if (!facilities.has(facilityId)) continue;
        const distance = Math.hypot(zone.position.x - building.position.x, zone.position.z - building.position.z);
        if (distance < bestDistance) {
          bestDistance = distance;
          bestId = facilityId;
        }
      }
      if (bestId !== undefined && bestDistance <= SHARED_YARD_RADIUS) this.facilityByOwner.set(business.buildingId, bestId);
    }
  }

  private isResidentAt(residentId: string, buildingId: string): boolean {
    const runtime = this.pedestrians.navigationRuntime(residentId);
    return runtime?.currentLocationId === buildingId;
  }

  /** True when the resident is home and the day leaves them no duty to attend. */
  private isFreeToShop(residentId: string): boolean {
    const runtime = this.pedestrians.navigationRuntime(residentId);
    if (!runtime) return false;
    const state = runtime.navigationState;
    if (state === "moving" || state === "requested" || state === "planning") return false;
    const home = this.homeByResident.get(residentId);
    if (home === undefined || runtime.currentLocationId !== home) return false;
    const entry = this.scheduleEntryAt(residentId, wrapMinute(this.minute));
    return entry !== undefined && ERRAND_ACTIVITIES.has(entry.activity);
  }

  private scheduleEntryAt(residentId: string, minuteOfDay: number): ScheduleEntry | undefined {
    const entries = this.scheduleByResident.get(residentId);
    if (!entries) return undefined;
    return entries.find((entry) => minuteOfDay >= entry.startMinute && minuteOfDay < entry.endMinute);
  }

  /** Walking home after an errand keeps the stage-4 schedule and the body in step. */
  private returnToSchedule(residentId: string): void {
    const minuteOfDay = wrapMinute(this.minute);
    const entry = this.scheduleEntryAt(residentId, minuteOfDay);
    const target = entry?.locationId ?? this.homeByResident.get(residentId);
    if (target === undefined) return;
    this.pedestrians.requestTrip({
      residentId,
      targetLocationId: target,
      activity: entry?.activity ?? "waking",
      targetMinuteOfDay: Math.min(MINUTES_PER_DAY - 1, minuteOfDay + 5),
      nowMinuteOfDay: minuteOfDay,
      atMinute: this.minute,
    });
  }

  private canProduce(business: EconomyBusiness, goodsId: string): boolean {
    return business.recipeIds.some((recipeId) => this.recipes.get(recipeId)?.outputGoodsId === goodsId);
  }

  private averageCostOf(inventoryId: string, goodsId: string): number {
    const record = this.inventories.get(inventoryId);
    const item = record?.items.get(goodsId);
    return item?.averageCost ?? 0;
  }

  private stockTotals(): { units: number; value: number } {
    let units = 0;
    let value = 0;
    for (const record of this.inventories.records()) {
      for (const item of record.items.values()) {
        if (item.quantity <= 0) continue;
        units += item.quantity;
        value += item.quantity * item.averageCost;
      }
    }
    return { units, value };
  }
}

function wrapMinute(minute: number): number {
  const wrapped = minute % MINUTES_PER_DAY;
  return wrapped < 0 ? wrapped + MINUTES_PER_DAY : wrapped;
}
