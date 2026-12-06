import { describe, expect, it } from "vitest";
import { GOODS } from "../../../src/data/economy/goods";
import { GoodsCatalog } from "../../../src/simulation/economy/catalog/goods-catalog";
import { InventoryManager } from "../../../src/simulation/economy/inventory/inventory-manager";

const catalog = new GoodsCatalog(GOODS);

function stocked(quantity: number): InventoryManager {
  const manager = new InventoryManager(catalog);
  manager.create({ id: "inv-wh", ownerId: "biz-warehouse", locationId: "bldg-0006" });
  manager.receive("inv-wh", { goodsId: "timber", quantity, unitCost: 32, sourceLocationId: "dock-003", atMinute: 0 });
  return manager;
}

describe("inventory reservations", () => {
  it("holds stock without removing it", () => {
    const manager = stocked(10);
    const reserved = manager.reserve("inv-wh", "timber", 4, "purchase-order-1");
    expect(reserved.ok).toBe(true);
    expect(manager.quantityOf("inv-wh", "timber")).toBe(10);
    expect(manager.availableOf("inv-wh", "timber")).toBe(6);
  });

  it("prevents a second reservation beyond availability", () => {
    const manager = stocked(10);
    expect(manager.reserve("inv-wh", "timber", 6).ok).toBe(true);
    expect(manager.reserve("inv-wh", "timber", 6)).toEqual({
      ok: false,
      reason: "insufficient-stock",
      detail: "timber",
    });
    expect(manager.availableOf("inv-wh", "timber")).toBe(4);
  });

  it("releases a reservation back to availability", () => {
    const manager = stocked(10);
    const reserved = manager.reserve("inv-wh", "timber", 5);
    expect(reserved.ok).toBe(true);
    if (!reserved.ok) return;
    expect(manager.release(reserved.value.id).ok).toBe(true);
    expect(manager.availableOf("inv-wh", "timber")).toBe(10);
    expect(manager.release(reserved.value.id)).toEqual({ ok: false, reason: "unknown-reservation" });
  });

  it("consumes a reservation into real stock", () => {
    const manager = stocked(10);
    const reserved = manager.reserve("inv-wh", "timber", 4);
    if (!reserved.ok) throw new Error("reserve failed");
    const consumed = manager.consume(reserved.value.id);
    expect(consumed.ok).toBe(true);
    if (!consumed.ok) return;
    expect(consumed.value.quantity).toBe(4);
    expect(consumed.value.unitCost).toBe(32);
    expect(manager.quantityOf("inv-wh", "timber")).toBe(6);
    expect(manager.availableOf("inv-wh", "timber")).toBe(6);
    expect(manager.consume(reserved.value.id)).toEqual({ ok: false, reason: "unknown-reservation" });
  });

  it("keeps reserved stock out of withdrawals", () => {
    const manager = stocked(5);
    manager.reserve("inv-wh", "timber", 5);
    expect(manager.withdraw("inv-wh", "timber", 1)).toEqual({
      ok: false,
      reason: "insufficient-stock",
      detail: "timber",
    });
  });

  it("rejects reservations for unknown goods or inventories", () => {
    const manager = stocked(1);
    expect(manager.reserve("inv-wh", "nope", 1)).toEqual({ ok: false, reason: "unknown-goods", detail: "nope" });
    expect(manager.reserve("inv-missing", "timber", 1)).toEqual({ ok: false, reason: "unknown-inventory" });
    expect(manager.reserve("inv-wh", "timber", -2)).toEqual({ ok: false, reason: "invalid-quantity" });
  });

  it("records the reservation purpose", () => {
    const manager = stocked(3);
    const reserved = manager.reserve("inv-wh", "timber", 2, "po-0001");
    if (!reserved.ok) throw new Error("reserve failed");
    expect(manager.reservation(reserved.value.id)?.purpose).toBe("po-0001");
  });
});
