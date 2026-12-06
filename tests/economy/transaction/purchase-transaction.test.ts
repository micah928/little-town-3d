import { describe, expect, it } from "vitest";
import { GOODS } from "../../../src/data/economy/goods";
import { GoodsCatalog } from "../../../src/simulation/economy/catalog/goods-catalog";
import { InventoryManager } from "../../../src/simulation/economy/inventory/inventory-manager";
import { LedgerManager } from "../../../src/simulation/economy/finance/ledger-manager";
import { AccountManager } from "../../../src/simulation/economy/finance/account-manager";
import { TransactionEngine } from "../../../src/simulation/economy/transactions/transaction-engine";

const catalog = new GoodsCatalog(GOODS);

function setup() {
  const inventories = new InventoryManager(catalog);
  const ledger = new LedgerManager();
  const accounts = new AccountManager(ledger);
  const engine = new TransactionEngine({ catalog, inventories, accounts, ledger });
  const shop = accounts.open({ ownerId: "biz-bldg-0003", ownerType: "business", balance: 0 });
  const customer = accounts.open({ ownerId: "res-0001", ownerType: "resident", balance: 400 });
  inventories.create({ id: "inv:shop", ownerId: "biz-bldg-0003", locationId: "bldg-0003", capacityUnits: 500 });
  inventories.receive("inv:shop", { goodsId: "cloth", quantity: 10, unitCost: 100, sourceLocationId: "warehouse-1", atMinute: 0 });
  return { inventories, ledger, accounts, engine, shop, customer };
}

describe("purchase transaction", () => {
  it("moves goods, money and ledger entries together", () => {
    const { inventories, ledger, accounts, engine, shop, customer } = setup();
    const result = engine.purchase({
      buyerId: "res-0001",
      sellerId: "biz-bldg-0003",
      buyerAccountId: customer.id,
      sellerAccountId: shop.id,
      sellerInventoryId: "inv:shop",
      goodsId: "cloth",
      quantity: 2,
      unitPrice: 134,
      atMinute: 600,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.totalAmount).toBe(268);
    expect(result.value.status).toBe("completed");
    expect(accounts.balanceOf(customer.id)).toBe(132);
    expect(accounts.balanceOf(shop.id)).toBe(268);
    expect(inventories.quantityOf("inv:shop", "cloth")).toBe(8);
    expect(inventories.availableOf("inv:shop", "cloth")).toBe(8);
    expect(ledger.count()).toBe(2);
    expect(ledger.filter({ category: "sales" }).length).toBe(2);
    expect(engine.summary().completed).toBe(1);
  });

  it("stores the goods when the buyer has an inventory", () => {
    const { inventories, engine, shop, customer } = setup();
    inventories.create({ id: "inv:home", ownerId: "hh-0001", locationId: "bldg-0039", capacityUnits: 200 });
    const result = engine.purchase({
      buyerId: "hh-0001",
      sellerId: "biz-bldg-0003",
      buyerAccountId: customer.id,
      sellerAccountId: shop.id,
      sellerInventoryId: "inv:shop",
      buyerInventoryId: "inv:home",
      goodsId: "cloth",
      quantity: 2,
      unitPrice: 134,
      atMinute: 600,
    });
    expect(result.ok).toBe(true);
    expect(inventories.quantityOf("inv:home", "cloth")).toBe(2);
    expect(inventories.quantityOf("inv:shop", "cloth")).toBe(8);
  });

  it("refuses to sell more than the shop holds", () => {
    const { inventories, accounts, engine, shop, customer } = setup();
    const result = engine.purchase({
      buyerId: "res-0001",
      sellerId: "biz-bldg-0003",
      buyerAccountId: customer.id,
      sellerAccountId: shop.id,
      sellerInventoryId: "inv:shop",
      goodsId: "cloth",
      quantity: 99,
      unitPrice: 134,
      atMinute: 600,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe("insufficient-stock");
    expect(result.transaction?.status).toBe("failed");
    expect(accounts.balanceOf(customer.id)).toBe(400);
    expect(inventories.quantityOf("inv:shop", "cloth")).toBe(10);
  });

  it("refuses when the buyer cannot pay and leaves no reservation behind", () => {
    const { inventories, accounts, engine, shop } = setup();
    const poor = accounts.open({ ownerId: "res-9999", ownerType: "resident", balance: 10 });
    const result = engine.purchase({
      buyerId: "res-9999",
      sellerId: "biz-bldg-0003",
      buyerAccountId: poor.id,
      sellerAccountId: shop.id,
      sellerInventoryId: "inv:shop",
      goodsId: "cloth",
      quantity: 2,
      unitPrice: 134,
      atMinute: 600,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe("insufficient-funds");
    expect(inventories.availableOf("inv:shop", "cloth")).toBe(10);
  });

  it("rejects duplicate transaction ids", () => {
    const { engine, shop, customer } = setup();
    const input = {
      buyerId: "res-0001",
      sellerId: "biz-bldg-0003",
      buyerAccountId: customer.id,
      sellerAccountId: shop.id,
      sellerInventoryId: "inv:shop",
      goodsId: "cloth",
      quantity: 1,
      unitPrice: 134,
      atMinute: 600,
      transactionId: "tx-fixed",
    };
    expect(engine.purchase(input).ok).toBe(true);
    const again = engine.purchase(input);
    expect(again.ok).toBe(false);
    if (again.ok) return;
    expect(again.reason).toBe("duplicate-transaction");
  });

  it("rejects fractional quantities and prices", () => {
    const { engine, shop, customer } = setup();
    const base = {
      buyerId: "res-0001",
      sellerId: "biz-bldg-0003",
      buyerAccountId: customer.id,
      sellerAccountId: shop.id,
      sellerInventoryId: "inv:shop",
      goodsId: "cloth",
      atMinute: 600,
    };
    const fractionalQuantity = engine.purchase({ ...base, quantity: 1.5, unitPrice: 100 });
    const fractionalPrice = engine.purchase({ ...base, quantity: 1, unitPrice: 0 });
    expect(fractionalQuantity.ok).toBe(false);
    expect(fractionalPrice.ok).toBe(false);
    if (fractionalPrice.ok) return;
    expect(fractionalPrice.reason).toBe("invalid-price");
  });
});
