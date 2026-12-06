import { describe, expect, it } from "vitest";
import { GOODS } from "../../../src/data/economy/goods";
import { GoodsCatalog } from "../../../src/simulation/economy/catalog/goods-catalog";
import { InventoryManager } from "../../../src/simulation/economy/inventory/inventory-manager";
import { LedgerManager } from "../../../src/simulation/economy/finance/ledger-manager";
import { AccountManager } from "../../../src/simulation/economy/finance/account-manager";
import { TransactionEngine } from "../../../src/simulation/economy/transactions/transaction-engine";

const catalog = new GoodsCatalog(GOODS);

function town() {
  const inventories = new InventoryManager(catalog);
  const ledger = new LedgerManager();
  const accounts = new AccountManager(ledger);
  accounts.open({ ownerId: "operator", ownerType: "operator", balance: 100000 });
  const engine = new TransactionEngine({ catalog, inventories, accounts, ledger });
  return { inventories, ledger, accounts, engine };
}

describe("transaction atomicity", () => {
  it("conserves money across many trades", () => {
    const { inventories, accounts, engine } = town();
    const shop = accounts.open({ ownerId: "shop", ownerType: "business", balance: 1000 });
    inventories.create({ id: "inv:shop", ownerId: "shop", locationId: "bldg-1", capacityUnits: 1000 });
    inventories.receive("inv:shop", { goodsId: "rice", quantity: 500, unitCost: 20, sourceLocationId: "wh", atMinute: 0 });
    const buyers = Array.from({ length: 20 }, (_unused, index) =>
      accounts.open({ ownerId: "res-" + index, ownerType: "resident", balance: 100 }),
    );
    const before = accounts.totalMoney();
    for (let index = 0; index < 20; index += 1) {
      const buyer = buyers[index]!;
      engine.purchase({
        buyerId: "res-" + index,
        sellerId: "shop",
        buyerAccountId: buyer.id,
        sellerAccountId: shop.id,
        sellerInventoryId: "inv:shop",
        goodsId: "rice",
        quantity: 2,
        unitPrice: 30,
        atMinute: 100 + index,
      });
    }
    expect(buyers.length).toBe(20);
    expect(accounts.totalMoney()).toBe(before);
    expect(inventories.quantityOf("inv:shop", "rice")).toBe(460);
    expect(engine.summary().completed).toBe(20);
  });

  it("conserves goods: opening stock minus sales equals the shelf", () => {
    const { inventories, accounts, engine } = town();
    const shop = accounts.open({ ownerId: "shop", ownerType: "business", balance: 500 });
    inventories.create({ id: "inv:shop", ownerId: "shop", locationId: "bldg-1", capacityUnits: 1000 });
    inventories.receive("inv:shop", { goodsId: "rice", quantity: 40, unitCost: 20, sourceLocationId: "wh", atMinute: 0 });
    const buyer = accounts.open({ ownerId: "res-1", ownerType: "resident", balance: 1000 });
    let sold = 0;
    for (let index = 0; index < 5; index += 1) {
      const result = engine.purchase({
        buyerId: "res-1",
        sellerId: "shop",
        buyerAccountId: buyer.id,
        sellerAccountId: shop.id,
        sellerInventoryId: "inv:shop",
        goodsId: "rice",
        quantity: 6,
        unitPrice: 30,
        atMinute: 200 + index,
      });
      if (result.ok) sold += result.value.quantity;
    }
    expect(sold).toBe(30);
    expect(inventories.quantityOf("inv:shop", "rice")).toBe(40 - sold);
  });

  it("rolls the money back when the buyer has no inventory to store the goods in", () => {
    const { inventories, accounts, engine } = town();
    const shop = accounts.open({ ownerId: "shop", ownerType: "business", balance: 0 });
    inventories.create({ id: "inv:shop", ownerId: "shop", locationId: "bldg-1", capacityUnits: 1000 });
    inventories.receive("inv:shop", { goodsId: "rice", quantity: 10, unitCost: 20, sourceLocationId: "wh", atMinute: 0 });
    const buyer = accounts.open({ ownerId: "res-1", ownerType: "resident", balance: 500 });
    const before = accounts.totalMoney();
    const result = engine.purchase({
      buyerId: "res-1",
      sellerId: "shop",
      buyerAccountId: buyer.id,
      sellerAccountId: shop.id,
      sellerInventoryId: "inv:shop",
      buyerInventoryId: "inv:missing",
      goodsId: "rice",
      quantity: 5,
      unitPrice: 30,
      atMinute: 300,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe("unknown-inventory");
    expect(accounts.balanceOf(buyer.id)).toBe(500);
    expect(accounts.balanceOf(shop.id)).toBe(0);
    expect(accounts.totalMoney()).toBe(before);
  });

  it("writes exactly two ledger entries for each completed trade", () => {
    const { inventories, ledger, accounts, engine } = town();
    const shop = accounts.open({ ownerId: "shop", ownerType: "business", balance: 0 });
    inventories.create({ id: "inv:shop", ownerId: "shop", locationId: "bldg-1", capacityUnits: 100 });
    inventories.receive("inv:shop", { goodsId: "rice", quantity: 5, unitCost: 20, sourceLocationId: "wh", atMinute: 0 });
    const buyer = accounts.open({ ownerId: "res-1", ownerType: "resident", balance: 100 });
    const result = engine.purchase({
      buyerId: "res-1",
      sellerId: "shop",
      buyerAccountId: buyer.id,
      sellerAccountId: shop.id,
      sellerInventoryId: "inv:shop",
      goodsId: "rice",
      quantity: 2,
      unitPrice: 30,
      atMinute: 400,
      transactionId: "tx-ledger",
    });
    expect(result.ok).toBe(true);
    const entries = ledger.filter({ transactionId: "tx-ledger" });
    expect(entries.length).toBe(2);
    expect(entries.map((entry) => entry.direction).sort()).toEqual(["credit", "debit"]);
    expect(entries.reduce((sum, entry) => sum + entry.amount, 0)).toBe(120);
  });
});
