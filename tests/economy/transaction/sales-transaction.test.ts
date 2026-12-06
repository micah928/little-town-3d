import { describe, expect, it } from "vitest";
import { GOODS } from "../../../src/data/economy/goods";
import { GoodsCatalog } from "../../../src/simulation/economy/catalog/goods-catalog";
import { InventoryManager } from "../../../src/simulation/economy/inventory/inventory-manager";
import { LedgerManager } from "../../../src/simulation/economy/finance/ledger-manager";
import { AccountManager } from "../../../src/simulation/economy/finance/account-manager";
import { TransactionEngine } from "../../../src/simulation/economy/transactions/transaction-engine";
import { sellToCustomer } from "../../../src/simulation/economy/transactions/sales-transaction";
import type { EconomyBusiness } from "../../../src/simulation/economy/business/business-types";

const catalog = new GoodsCatalog(GOODS);

function setup() {
  const inventories = new InventoryManager(catalog);
  const ledger = new LedgerManager();
  const accounts = new AccountManager(ledger);
  const engine = new TransactionEngine({ catalog, inventories, accounts, ledger });
  const shopAccount = accounts.open({ ownerId: "biz-bldg-0002", ownerType: "business", balance: 0 });
  const customer = accounts.open({ ownerId: "res-0010", ownerType: "resident", balance: 200 });
  inventories.create({ id: "inv:teahouse", ownerId: "biz-bldg-0002", locationId: "bldg-0002", capacityUnits: 300 });
  const business: EconomyBusiness = {
    id: "biz-bldg-0002",
    buildingId: "bldg-0002",
    name: "张家茶坊",
    type: "teahouse",
    trade: "teahouse",
    ownerResidentIds: ["res-0010"],
    staffResidentIds: [],
    openingHours: [{ openMinute: 390, closeMinute: 1260 }],
    capacity: 2,
    inventoryId: "inv:teahouse",
    accountId: shopAccount.id,
    productIds: ["tea-service"],
    recipeIds: ["recipe-teahouse-brew"],
    restockRules: [],
    operatingState: "open",
    wholesale: false,
    locationId: "bldg-0002",
  };
  return { inventories, ledger, accounts, engine, business, customer, shopAccount };
}

describe("sales transaction", () => {
  it("settles a cup of tea against the shop counter", () => {
    const { accounts, engine, business, customer, shopAccount } = setup();
    const result = sellToCustomer(engine, {
      business,
      buyerId: "res-0010",
      buyerAccountId: customer.id,
      goodsId: "tea-service",
      quantity: 2,
      unitPrice: 32,
      atMinute: 700,
    });
    expect(result.ok).toBe(true);
    expect(accounts.balanceOf(customer.id)).toBe(136);
    expect(accounts.balanceOf(shopAccount.id)).toBe(64);
    expect(engine.statsOf().unitsOf("tea-service")).toBe(2);
    expect(engine.statsOf().unitsSoldBy("biz-bldg-0002")).toBe(2);
    expect(engine.statsOf().unitsSoldBy("biz-nobody")).toBe(0);
    expect(engine.statsOf().revenueOf("biz-bldg-0002")).toBe(64);
    expect(engine.statsOf().spendOf("res-0010")).toBe(64);
  });

  it("charges nothing when the customer is short of money", () => {
    const { accounts, engine, business, customer } = setup();
    const result = sellToCustomer(engine, {
      business,
      buyerId: "res-0010",
      buyerAccountId: customer.id,
      goodsId: "tea-service",
      quantity: 20,
      unitPrice: 32,
      atMinute: 700,
    });
    expect(result.ok).toBe(false);
    expect(accounts.balanceOf(customer.id)).toBe(200);
    expect(engine.summary().completed).toBe(0);
  });

  it("refuses to shelve a made-to-order service in a home inventory", () => {
    const { inventories, engine, business, customer } = setup();
    inventories.create({ id: "inv:home", ownerId: "hh-1", locationId: "bldg-1", capacityUnits: 50 });
    const result = sellToCustomer(engine, {
      business,
      buyerId: "res-0010",
      buyerAccountId: customer.id,
      buyerInventoryId: "inv:home",
      goodsId: "tea-service",
      quantity: 1,
      unitPrice: 32,
      atMinute: 700,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe("not-storable");
  });

  it("reports the top selling goods", () => {
    const { engine, business, customer } = setup();
    sellToCustomer(engine, { business, buyerId: "res-0010", buyerAccountId: customer.id, goodsId: "tea-service", quantity: 3, unitPrice: 30, atMinute: 700 });
    sellToCustomer(engine, { business, buyerId: "res-0010", buyerAccountId: customer.id, goodsId: "tea-service", quantity: 1, unitPrice: 30, atMinute: 710 });
    expect(engine.statsOf().topGoods(3)).toEqual([{ goodsId: "tea-service", units: 4 }]);
  });

  it("sells shelf stock and empties the batch", () => {
    const { inventories, engine, business, customer } = setup();
    inventories.receive("inv:teahouse", { goodsId: "tea-leaf", quantity: 5, unitCost: 110, sourceLocationId: "wh", atMinute: 0 });
    const sold = sellToCustomer(engine, {
      business: { ...business, productIds: ["tea-leaf"], trade: "teahouse" },
      buyerId: "res-0010",
      buyerAccountId: customer.id,
      goodsId: "tea-leaf",
      quantity: 5,
      unitPrice: 30,
      atMinute: 720,
    });
    expect(sold.ok).toBe(true);
    expect(inventories.quantityOf("inv:teahouse", "tea-leaf")).toBe(0);
  });
});
