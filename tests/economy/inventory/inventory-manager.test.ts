import { describe, expect, it } from "vitest";
import { GOODS } from "../../../src/data/economy/goods";
import { GoodsCatalog } from "../../../src/simulation/economy/catalog/goods-catalog";
import { InventoryManager } from "../../../src/simulation/economy/inventory/inventory-manager";

const catalog = new GoodsCatalog(GOODS);

function freshManager(): InventoryManager {
  const manager = new InventoryManager(catalog);
  manager.create({ id: "inv-shop", ownerId: "biz-storefront-1", locationId: "bldg-0001" });
  return manager;
}

describe("inventory manager", () => {
  it("receives stock and reports quantities", () => {
    const manager = freshManager();
    const result = manager.receive("inv-shop", {
      goodsId: "rice",
      quantity: 12,
      unitCost: 24,
      sourceLocationId: "dock-001",
      atMinute: 360,
    });
    expect(result.ok).toBe(true);
    expect(manager.quantityOf("inv-shop", "rice")).toBe(12);
    expect(manager.availableOf("inv-shop", "rice")).toBe(12);
    expect(manager.unitsOf("inv-shop")).toBe(12);
    expect(manager.weightOf("inv-shop")).toBeCloseTo(14.4, 5);
  });

  it("rejects unknown inventories and bad quantities", () => {
    const manager = freshManager();
    expect(manager.receive("inv-missing", { goodsId: "rice", quantity: 1, unitCost: 10, sourceLocationId: "x", atMinute: 0 })).toEqual({
      ok: false,
      reason: "unknown-inventory",
    });
    expect(manager.receive("inv-shop", { goodsId: "rice", quantity: 0, unitCost: 10, sourceLocationId: "x", atMinute: 0 })).toEqual({
      ok: false,
      reason: "invalid-quantity",
    });
    expect(manager.receive("inv-shop", { goodsId: "nope", quantity: 1, unitCost: 10, sourceLocationId: "x", atMinute: 0 })).toEqual({
      ok: false,
      reason: "unknown-goods",
      detail: "nope",
    });
  });

  it("refuses to store services", () => {
    const manager = freshManager();
    const result = manager.receive("inv-shop", {
      goodsId: "meal",
      quantity: 4,
      unitCost: 30,
      sourceLocationId: "biz-restaurant",
      atMinute: 100,
    });
    expect(result).toEqual({ ok: false, reason: "not-storable", detail: "meal" });
  });

  it("keeps a weighted average unit cost", () => {
    const manager = freshManager();
    manager.receive("inv-shop", { goodsId: "tea-leaf", quantity: 10, unitCost: 90, sourceLocationId: "wh-1", atMinute: 0 });
    manager.receive("inv-shop", { goodsId: "tea-leaf", quantity: 10, unitCost: 110, sourceLocationId: "wh-1", atMinute: 30 });
    const item = manager.snapshot("inv-shop")?.items.find((entry) => entry.goodsId === "tea-leaf");
    expect(item?.quantity).toBe(20);
    expect(item?.averageCost).toBe(100);
  });

  it("withdraws FIFO and never goes negative", () => {
    const manager = freshManager();
    manager.receive("inv-shop", { goodsId: "cloth", quantity: 4, unitCost: 100, sourceLocationId: "wh-1", atMinute: 0 });
    manager.receive("inv-shop", { goodsId: "cloth", quantity: 4, unitCost: 140, sourceLocationId: "wh-1", atMinute: 10 });
    const first = manager.withdraw("inv-shop", "cloth", 6);
    expect(first.ok).toBe(true);
    if (first.ok) expect(first.value.unitCost).toBe(113);
    expect(manager.quantityOf("inv-shop", "cloth")).toBe(2);
    const tooMuch = manager.withdraw("inv-shop", "cloth", 3);
    expect(tooMuch).toEqual({ ok: false, reason: "insufficient-stock", detail: "cloth" });
    expect(manager.quantityOf("inv-shop", "cloth")).toBe(2);
  });

  it("creates an inventory only once", () => {
    const manager = freshManager();
    const again = manager.create({ id: "inv-shop", ownerId: "other", locationId: "elsewhere" });
    expect(again.ownerId).toBe("biz-storefront-1");
    expect(manager.ids()).toEqual(["inv-shop"]);
  });

  it("totals a good across inventories", () => {
    const manager = freshManager();
    manager.create({ id: "inv-wh", ownerId: "biz-warehouse-1", locationId: "bldg-0006" });
    manager.receive("inv-shop", { goodsId: "salt", quantity: 3, unitCost: 36, sourceLocationId: "dock-001", atMinute: 0 });
    manager.receive("inv-wh", { goodsId: "salt", quantity: 9, unitCost: 34, sourceLocationId: "dock-001", atMinute: 0 });
    expect(manager.totalQuantity("salt")).toBe(12);
    expect(manager.snapshots()).toHaveLength(2);
  });
});
