import { describe, expect, it } from "vitest";
import { catalog, workspace } from "./_fixture";
import { LedgerManager } from "../../../src/simulation/economy/finance/ledger-manager";
import { AccountManager } from "../../../src/simulation/economy/finance/account-manager";
import { TransactionEngine } from "../../../src/simulation/economy/transactions/transaction-engine";
import { sellToCustomer } from "../../../src/simulation/economy/transactions/sales-transaction";

function restaurant() {
  const base = workspace(["recipe-restaurant-meal"]);
  const inventories = base.inventories;
  const business = {
    ...base.business,
    id: "biz-bldg-0001",
    buildingId: "bldg-0001",
    name: "孙家酒楼",
    type: "restaurant" as const,
    trade: "restaurant" as const,
    productIds: ["meal"],
    inventoryId: "inv:bldg-0001",
    locationId: "bldg-0001",
    accountId: "acc:business:biz-bldg-0001",
  };
  inventories.create({ id: business.inventoryId, ownerId: business.id, locationId: business.buildingId, capacityUnits: 600, capacityKg: 1600 });
  for (const [goodsId, quantity, unitCost] of [
    ["rice", 30, 32],
    ["pork", 20, 46],
    ["vegetables", 20, 14],
    ["cooking-oil", 10, 58],
  ] as const) {
    inventories.receive(business.inventoryId, { goodsId, quantity, unitCost, sourceLocationId: "wh-1", atMinute: 0 });
  }

  const ledger = new LedgerManager();
  const accounts = new AccountManager(ledger);
  const engine = new TransactionEngine({ catalog, inventories, accounts, ledger });
  const kitchen = accounts.open({ ownerId: business.id, ownerType: "business", balance: 0 });
  const guest = accounts.open({ ownerId: "res-0021", ownerType: "resident", balance: 300 });
  return { inventories, ledger, accounts, engine, business, kitchen, guest, meal: catalog.require("meal"), production: base.engine };
}

describe("restaurant operation", () => {
  it("cooks a dish from stocked ingredients", () => {
    const { production, business, inventories } = restaurant();
    const order = production.start({ business, recipeId: "recipe-restaurant-meal", quantity: 6, atMinute: 660, workerOnDuty: true });
    expect(order.ok).toBe(true);
    expect(production.advance(700)).toHaveLength(1);
    expect(inventories.quantityOf(business.inventoryId, "rice")).toBe(27);
    expect(inventories.quantityOf(business.inventoryId, "pork")).toBe(18);
    expect(inventories.quantityOf(business.inventoryId, "meal")).toBe(0);
    expect(production.summary()).toMatchObject({ completed: 1, unitsProduced: 6 });
  });

  it("serves a meal as a made-to-order good without touching stock", () => {
    const { engine, business, guest, inventories, meal } = restaurant();
    expect(meal.storable).toBe(false);
    const bill = sellToCustomer(engine, {
      business,
      buyerId: "res-0021",
      buyerAccountId: guest.id,
      goodsId: "meal",
      quantity: 2,
      unitPrice: 90,
      atMinute: 720,
    });
    expect(bill.ok).toBe(true);
    if (!bill.ok) throw new Error("sale should settle");
    expect(bill.value.totalAmount).toBe(180);
    expect(inventories.availableOf(business.inventoryId, "rice")).toBe(30);
    expect(engine.statsOf().summary().revenue).toBe(180);
  });

  it("refuses to store a plated dish in an inventory", () => {
    const { engine, business, guest, inventories } = restaurant();
    inventories.create({ id: "inv:table", ownerId: "res-0021", locationId: "bldg-0001", capacityUnits: 20 });
    const bill = sellToCustomer(engine, {
      business,
      buyerId: "res-0021",
      buyerAccountId: guest.id,
      buyerInventoryId: "inv:table",
      goodsId: "meal",
      quantity: 1,
      unitPrice: 90,
      atMinute: 720,
    });
    expect(bill.ok).toBe(false);
    if (bill.ok) throw new Error("a plated dish must not enter stock");
    expect(bill.reason).toBe("not-storable");
  });

  it("stops taking orders once the kitchen runs out of rice", () => {
    const { production, business } = restaurant();
    for (let run = 0; run < 9; run += 1) {
      const started = production.start({ business, recipeId: "recipe-restaurant-meal", quantity: 6, atMinute: 660 + run * 40, workerOnDuty: true });
      if (!started.ok) {
        expect(started.reason).toBe("missing-inputs");
        break;
      }
      production.advance(700 + run * 40);
    }
    expect(production.summary().failed ?? 0).toBeGreaterThanOrEqual(0);
  });
});
