import { describe, expect, it } from "vitest";
import { workspace } from "./_fixture";

describe("procurement in one shared yard", () => {
  it("hands the goods over on the spot instead of queueing a cart", () => {
    const { inventories, accounts, ledger, shop, warehouse, dispatcher, procurement } = workspace({
      facilityIdFor: () => "yard-shared",
    });

    const raised = procurement.plan(100);

    expect(raised).toHaveLength(1);
    const order = raised[0]!;
    expect(order.status).toBe("received");
    expect(order.receivedAt).toBe(100);
    expect(order.transportTaskId).toBeUndefined();
    expect(order.cargoId).toBeUndefined();
    expect(dispatcher.calls).toHaveLength(0);
    expect(inventories.quantityOf(shop.inventoryId, "cloth")).toBe(10);
    expect(inventories.quantityOf(warehouse.inventoryId, "cloth")).toBe(12);
    expect(accounts.balanceOf(shop.accountId)).toBe(5000 - order.totalCost);
    expect(accounts.balanceOf(warehouse.accountId)).toBe(200 + order.totalCost);
    expect(procurement.heldFor(shop.accountId)).toBe(0);
    expect(procurement.summary()).toMatchObject({ received: 1, dispatched: 0, unitsReceived: 8, spend: order.totalCost, open: 0 });
    const payments = ledger.filter({ category: "procurement" });
    expect(payments).toHaveLength(2);
    expect(payments.every((entry) => entry.transactionId === "po:" + order.id + ":payment")).toBe(true);
  });

  it("leaves the supplier's reservation alone when the buyer has no room", () => {
    const { inventories, accounts, shop, warehouse, procurement } = workspace({
      facilityIdFor: () => "yard-shared",
    });
    // Fill the shop's storeroom so the handover cannot land.
    const capacity = inventories.get(shop.inventoryId)!.capacityUnits;
    const free = capacity - inventories.quantityOf(shop.inventoryId, "cloth");
    inventories.receive(shop.inventoryId, {
      goodsId: "hemp",
      quantity: free,
      unitCost: 10,
      sourceLocationId: "outside",
      atMinute: 0,
    });

    const raised = procurement.plan(100);

    expect(raised).toHaveLength(0);
    expect(inventories.quantityOf(warehouse.inventoryId, "cloth")).toBe(20);
    expect(inventories.availableOf(warehouse.inventoryId, "cloth")).toBe(20);
    expect(accounts.balanceOf(shop.accountId)).toBe(5000);
    expect(procurement.summary()).toMatchObject({ received: 0, cancelled: 1 });
  });
});
