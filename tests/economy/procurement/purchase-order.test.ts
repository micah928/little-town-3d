import { describe, expect, it } from "vitest";
import { workspace } from "./_fixture";

describe("purchase orders", () => {
  it("reserves supplier stock and freezes funds without paying yet", () => {
    const { inventories, accounts, shop, warehouse, dispatcher, procurement } = workspace();

    const raised = procurement.plan(100);

    expect(raised).toHaveLength(1);
    const order = raised[0]!;
    expect(order.status).toBe("dispatched");
    expect(order.quantity).toBe(8);
    expect(order.cargoId).toBe("cargo-1");
    expect(inventories.availableOf(warehouse.inventoryId, "cloth")).toBe(12);
    expect(accounts.balanceOf(shop.accountId)).toBe(5000);
    expect(procurement.heldFor(shop.accountId)).toBe(order.totalCost);
    expect(dispatcher.calls[0]).toMatchObject({ sourceLocationId: "facility:wh-1", destinationLocationId: "facility:shop-1", transportMode: "cart" });
  });

  it("books goods in and pays the supplier only on delivery", () => {
    const { inventories, accounts, ledger, shop, warehouse, procurement } = workspace();
    const order = procurement.plan(100)[0]!;

    const received = procurement.receive(order.id, 160);

    expect(received.ok).toBe(true);
    expect(received.order?.status).toBe("received");
    expect(inventories.quantityOf(shop.inventoryId, "cloth")).toBe(10);
    expect(inventories.quantityOf(warehouse.inventoryId, "cloth")).toBe(12);
    expect(accounts.balanceOf(shop.accountId)).toBe(5000 - order.totalCost);
    expect(accounts.balanceOf(warehouse.accountId)).toBe(200 + order.totalCost);
    expect(procurement.heldFor(shop.accountId)).toBe(0);
    const payments = ledger.filter({ category: "procurement" });
    expect(payments).toHaveLength(2);
    expect(payments.every((entry) => entry.transactionId === "po:" + order.id + ":payment")).toBe(true);
  });

  it("releases the reservation and the held funds when cancelled", () => {
    const { inventories, shop, warehouse, procurement } = workspace();
    const order = procurement.plan(100)[0]!;

    procurement.cancel(order.id, "changed-mind", 120);

    expect(procurement.of(order.id)?.status).toBe("cancelled");
    expect(inventories.availableOf(warehouse.inventoryId, "cloth")).toBe(20);
    expect(procurement.heldFor(shop.accountId)).toBe(0);
  });

  it("shrinks the order to the shop's till instead of failing", () => {
    const { inventories, accounts, shop, warehouse, procurement } = workspace();
    accounts.transfer({
      fromAccountId: shop.accountId,
      toAccountId: warehouse.accountId,
      amount: 4860,
      category: "procurement",
      transactionId: "drain",
      atMinute: 1,
      description: "drain shop funds",
    });

    const raised = procurement.plan(100);

    expect(raised).toHaveLength(1);
    expect(raised[0]!.quantity).toBe(1);
    expect(raised[0]!.totalCost).toBeLessThanOrEqual(accounts.balanceOf(shop.accountId));
    expect(procurement.heldFor(shop.accountId)).toBe(raised[0]!.totalCost);
    expect(inventories.availableOf(warehouse.inventoryId, "cloth")).toBe(19);
  });

  it("raises nothing when the till cannot cover a single unit", () => {
    const { inventories, accounts, ledger, shop, warehouse, procurement } = workspace();
    accounts.transfer({
      fromAccountId: shop.accountId,
      toAccountId: warehouse.accountId,
      amount: 4990,
      category: "procurement",
      transactionId: "drain",
      atMinute: 1,
      description: "drain shop funds",
    });

    const raised = procurement.plan(100);

    expect(raised).toHaveLength(0);
    expect(procurement.list()).toHaveLength(0);
    expect(inventories.availableOf(warehouse.inventoryId, "cloth")).toBe(20);
    expect(ledger.count()).toBe(2);
  });

  it("cancels without leaving stock reserved when no cart can be booked", () => {
    const { inventories, warehouse, dispatcher, procurement } = workspace();
    dispatcher.accept = false;

    const raised = procurement.plan(100);

    expect(raised).toHaveLength(0);
    expect(procurement.list()[0]?.status).toBe("cancelled");
    expect(procurement.list()[0]?.failureReason).toBe("no-transport");
    expect(inventories.availableOf(warehouse.inventoryId, "cloth")).toBe(20);
  });

  it("pays a received order exactly once", () => {
    const { accounts, shop, procurement } = workspace();
    const order = procurement.plan(100)[0]!;
    procurement.receive(order.id, 160);
    const balanceAfterFirst = accounts.balanceOf(shop.accountId);

    const again = procurement.receive(order.id, 170);

    expect(again.ok).toBe(false);
    expect(again.reason).toBe("not-required");
    expect(accounts.balanceOf(shop.accountId)).toBe(balanceAfterFirst);
  });
});