import { describe, expect, it } from "vitest";
import { workspace } from "./_fixture";

describe("warehouse to shop restock", () => {
  it("runs the whole cycle: plan, dispatch, deliver, shelf restocked", () => {
    const { inventories, accounts, shop, warehouse, dispatcher, procurement } = workspace();
    inventories.withdraw(shop.inventoryId, "cloth", 2);
    const clothTotal = () =>
      inventories.quantityOf(shop.inventoryId, "cloth") + inventories.quantityOf(warehouse.inventoryId, "cloth");
    const goodsBefore = clothTotal();

    const order = procurement.plan(200)[0]!;
    expect(dispatcher.calls).toHaveLength(1);
    expect(procurement.summary()).toMatchObject({ created: 1, dispatched: 1, received: 0, open: 1 });

    const received = procurement.receive(order.id, 215);

    expect(received.ok).toBe(true);
    expect(inventories.quantityOf(shop.inventoryId, "cloth")).toBe(10);
    expect(clothTotal()).toBe(goodsBefore);
    expect(accounts.balanceOf(shop.accountId) + accounts.balanceOf(warehouse.accountId)).toBe(5200);
    expect(procurement.summary()).toMatchObject({ created: 1, received: 1, unitsReceived: 10, open: 0 });
    const supplierLeft = inventories.availableOf(warehouse.inventoryId, "cloth");
    expect(supplierLeft).toBe(10);
  });

  it("does not raise a second order while one is still in transit", () => {
    const { inventories, shop, procurement } = workspace();
    inventories.withdraw(shop.inventoryId, "cloth", 2);

    procurement.plan(200);
    const second = procurement.plan(230);

    expect(second).toEqual([]);
    expect(procurement.list()).toHaveLength(1);
  });

  it("routes deliveries through the stage-5 booking and ignores other tasks", () => {
    const { inventories, shop, procurement } = workspace();
    inventories.withdraw(shop.inventoryId, "cloth", 2);
    const order = procurement.plan(200)[0]!;

    const missing = procurement.receive("purchase-99999", 215);
    expect(missing.ok).toBe(false);

    procurement.receive(order.id, 215);
    expect(inventories.availableOf(shop.inventoryId, "cloth")).toBe(10);
  });

  it("exposes open orders and held funds for the UI", () => {
    const { inventories, shop, procurement } = workspace();
    inventories.withdraw(shop.inventoryId, "cloth", 2);
    const order = procurement.plan(200)[0]!;

    expect(procurement.open().map((entry) => entry.id)).toEqual([order.id]);
    expect(procurement.of(order.id)?.status).toBe("dispatched");
    expect(procurement.heldFor(shop.accountId)).toBe(order.totalCost);
    expect(procurement.summary().open).toBe(1);
  });
});