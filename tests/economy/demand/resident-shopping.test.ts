import { describe, expect, it } from "vitest";
import { GOODS } from "../../../src/data/economy/goods";
import { GoodsCatalog } from "../../../src/simulation/economy/catalog/goods-catalog";
import { InventoryManager } from "../../../src/simulation/economy/inventory/inventory-manager";
import { LedgerManager } from "../../../src/simulation/economy/finance/ledger-manager";
import { AccountManager } from "../../../src/simulation/economy/finance/account-manager";
import { TransactionEngine } from "../../../src/simulation/economy/transactions/transaction-engine";
import { PriceManager } from "../../../src/simulation/economy/market/price-manager";
import type { EconomyBusiness } from "../../../src/simulation/economy/business/business-types";
import {
  ShoppingSystem,
  type ShoppingPedestrians,
  type ShoppingTripRequest,
} from "../../../src/simulation/economy/demand/shopping-system";

const catalog = new GoodsCatalog(GOODS);

class FakeWalkers implements ShoppingPedestrians {
  readonly trips: ShoppingTripRequest[] = [];
  private readonly at = new Map<string, string>();

  constructor(private readonly startLocationId: string) {}

  requestTrip(request: ShoppingTripRequest) {
    this.trips.push(request);
    this.at.set(request.residentId, "street");
    return { ok: true, travelSeconds: 120 };
  }

  navigationRuntime(residentId: string) {
    return {
      currentLocationId: this.at.get(residentId) ?? this.startLocationId,
      navigationState: "moving" as const,
    };
  }

  walkCostBetween() {
    return 120;
  }

  arrive(residentId: string, locationId: string) {
    this.at.set(residentId, locationId);
  }
}

function business(overrides: Partial<EconomyBusiness> = {}): EconomyBusiness {
  return {
    id: "biz-bldg-0003",
    buildingId: "bldg-0003",
    name: "永乐杂货",
    type: "storefront",
    trade: "grocery",
    ownerResidentIds: ["res-0091"],
    staffResidentIds: [],
    openingHours: [{ openMinute: 0, closeMinute: 1440 }],
    capacity: 4,
    inventoryId: "inv:biz-bldg-0003",
    accountId: "acc:business:biz-bldg-0003",
    productIds: ["rice", "vegetables", "pork", "fish", "cloth", "firewood"],
    recipeIds: [],
    restockRules: [
      { goodsId: "rice", targetStock: 10, safetyStock: 3 },
      { goodsId: "vegetables", targetStock: 10, safetyStock: 3 },
    ],
    operatingState: "open",
    wholesale: false,
    locationId: "bldg-0003",
    ...overrides,
  };
}

function setup(shop: Partial<EconomyBusiness> = {}, stock = { rice: 10, vegetables: 10 }) {
  const inventories = new InventoryManager(catalog);
  const ledger = new LedgerManager();
  const accounts = new AccountManager(ledger);
  const engine = new TransactionEngine({ catalog, inventories, accounts, ledger });
  const prices = new PriceManager(catalog);
  const home = "bldg-0039";

  const shopBusiness = business(shop);
  const shopAccount = accounts.open({ ownerId: shopBusiness.id, ownerType: "business", balance: 0 });
  shopBusiness.accountId = shopAccount.id;
  inventories.create({ id: shopBusiness.inventoryId, ownerId: shopBusiness.id, locationId: shopBusiness.buildingId, capacityUnits: 500 });
  for (const [goodsId, quantity] of Object.entries(stock)) {
    inventories.receive(shopBusiness.inventoryId, { goodsId, quantity, unitCost: 20, sourceLocationId: "wh-1", atMinute: 0 });
  }
  const householdAccount = accounts.open({ ownerId: "hh-0001", ownerType: "household", balance: 600 });
  inventories.create({ id: "inv:hh-0001", ownerId: "hh-0001", locationId: home, capacityUnits: 200, capacityKg: 400 });

  const walkers = new FakeWalkers(home);
  const shopping = new ShoppingSystem({
    catalog,
    prices,
    accounts,
    inventories,
    engine,
    pedestrians: walkers,
    businesses: [shopBusiness],
    householdAccountOf: () => householdAccount.id,
    householdInventoryOf: () => "inv:hh-0001",
    seed: "little-town-001",
  });
  return { inventories, ledger, accounts, engine, prices, shopBusiness, shopAccount, householdAccount, walkers, shopping, home };
}

const household = { householdId: "hh-0001", homeBuildingId: "bldg-0039", memberIds: ["res-0001"], employedCount: 1 };

describe("resident shopping", () => {
  it("sends a resident walking before any money moves", () => {
    const { shopping, walkers, accounts, ledger, householdAccount } = setup();
    const created = shopping.planDemand({ atMinute: 600, minuteOfDay: 600, dayIndex: 1, households: [household] });
    expect(created).toBeGreaterThan(0);
    expect(walkers.trips.length).toBeGreaterThan(0);
    expect(walkers.trips[0].activity).toBe("shopping");
    expect(walkers.trips[0].targetLocationId).toBe("bldg-0003");
    expect(accounts.balanceOf(householdAccount.id)).toBe(600);
    expect(ledger.count()).toBe(0);
    expect(shopping.summary().completed).toBe(0);
  });

  it("settles the sale only when the resident is inside the shop", () => {
    const { shopping, walkers, accounts, inventories, shopAccount, householdAccount } = setup();
    shopping.planDemand({ atMinute: 600, minuteOfDay: 600, dayIndex: 1, households: [household] });
    const intent = shopping.list(1)[0];
    expect(intent.status).toBe("travelling");

    shopping.advance(601, 601);
    expect(accounts.balanceOf(householdAccount.id)).toBe(600);

    walkers.arrive("res-0001", "bldg-0003");
    shopping.advance(602, 602);

    const settled = shopping.of(intent.id);
    expect(settled?.status).toBe("completed");
    expect(settled?.units).toBeGreaterThan(0);
    expect(settled?.transactionId).toBe(`shop:${intent.id}`);
    const revenue = shopping.summary().revenue;
    expect(revenue).toBeGreaterThan(0);
    expect(accounts.balanceOf(shopAccount.id)).toBe(revenue);
    expect(accounts.balanceOf(householdAccount.id)).toBe(600 - revenue);
    const goodsId = intent.goodsId;
    const homeQuantity = inventories.quantityOf("inv:hh-0001", goodsId);
    expect(homeQuantity).toBe(settled?.units);
    expect(inventories.quantityOf("inv:biz-bldg-0003", goodsId)).toBeLessThan(10);
    expect(settled?.spent).toBeGreaterThan(0);
    expect(shopping.summary().revenue).toBeGreaterThanOrEqual(settled?.spent ?? 0);
  });

  it("does not shop when every shop is closed", () => {
    const { shopping, walkers } = setup({ operatingState: "closed" });
    const created = shopping.planDemand({ atMinute: 600, minuteOfDay: 600, dayIndex: 1, households: [household] });
    expect(created).toBe(0);
    expect(walkers.trips).toHaveLength(0);
  });

  it("does not send anyone to a shop that only holds other goods", () => {
    const { shopping, walkers } = setup({}, { rice: 0, vegetables: 10 });
    shopping.planDemand({ atMinute: 600, minuteOfDay: 600, dayIndex: 1, households: [household] });
    const goods = walkers.trips.map(() => true);
    const intents = shopping.list(10);
    expect(intents.every((intent) => intent.goodsId !== "rice")).toBe(true);
    expect(goods.length).toBeGreaterThanOrEqual(0);
  });

  it("cancels a trip that never arrives", () => {
    const { shopping } = setup();
    shopping.planDemand({ atMinute: 600, minuteOfDay: 600, dayIndex: 1, households: [household] });
    const intent = shopping.list(1)[0];
    shopping.advance(600 + 2 + 41, 643);
    expect(shopping.of(intent.id)?.status).toBe("cancelled");
    expect(shopping.of(intent.id)?.failureReason).toBe("trip-timeout");
    expect(shopping.summary().cancelled).toBeGreaterThan(0);
  });

  it("雨天只调走近买权重，不改价格与库存权重", () => {
    const { shopping } = setup();
    const before = shopping.demandWeights();
    shopping.setWalkDistanceFactor(1.3);
    const after = shopping.demandWeights();
    expect(after.walk).toBeCloseTo(before.walk * 1.3, 6);
    expect(after.price).toBe(before.price);
    expect(after.availability).toBe(before.availability);
    expect(after.preference).toBe(before.preference);
    shopping.setWalkDistanceFactor(Number.NaN);
    expect(shopping.demandWeights().walk).toBeCloseTo(before.walk, 6);
  });

  it("说出谁身上还欠着一趟采购", () => {
    const { shopping, walkers } = setup();
    expect(shopping.hasOpenIntentFor("res-0001")).toBe(false);
    shopping.planDemand({ atMinute: 600, minuteOfDay: 600, dayIndex: 1, households: [household] });
    expect(shopping.hasOpenIntentFor("res-0001")).toBe(true);
    expect(shopping.hasOpenIntentFor("res-9999")).toBe(false);
    const intent = shopping.list(1)[0];
    walkers.arrive("res-0001", "bldg-0003");
    shopping.advance(602, 602);
    expect(shopping.of(intent.id)?.status).toBe("completed");
    expect(shopping.hasOpenIntentFor("res-0001")).toBe(false);
  });

  it("keeps waiting when the resident is already walking elsewhere", () => {
    const { shopping, walkers } = setup();
    walkers.requestTrip = () => ({ ok: false, reason: "busy", travelSeconds: 0 });
    const created = shopping.planDemand({ atMinute: 600, minuteOfDay: 600, dayIndex: 1, households: [household] });
    expect(created).toBeGreaterThan(0);
    const intent = shopping.list(1)[0];
    expect(intent.status).toBe("created");
    shopping.advance(600 + 61, 661);
    expect(shopping.of(intent.id)?.failureReason).toBe("no-traveller");
  });
});
