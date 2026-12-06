import { describe, expect, it } from "vitest";
import { GOODS } from "../../../src/data/economy/goods";
import { GoodsCatalog } from "../../../src/simulation/economy/catalog/goods-catalog";
import { InventoryManager } from "../../../src/simulation/economy/inventory/inventory-manager";
import { capacityHeadroom, capacityStatus, storageLoadOf } from "../../../src/simulation/economy/inventory/storage-capacity";

const catalog = new GoodsCatalog(GOODS);

describe("storage capacity", () => {
  it("counts units and weight of live lots", () => {
    const manager = new InventoryManager(catalog);
    const record = manager.create({ id: "inv", ownerId: "biz", locationId: "bldg-0001" });
    manager.receive("inv", { goodsId: "rice", quantity: 10, unitCost: 24, sourceLocationId: "wh-1", atMinute: 0 });
    manager.receive("inv", { goodsId: "porcelain", quantity: 5, unitCost: 52, sourceLocationId: "wh-1", atMinute: 0 });
    const load = storageLoadOf(record, catalog);
    expect(load.units).toBe(15);
    expect(load.weightKg).toBeCloseTo(10 * 1.2 + 5 * 1.1, 5);
  });

  it("blocks a receipt that would exceed the unit capacity", () => {
    const manager = new InventoryManager(catalog);
    manager.create({ id: "inv", ownerId: "biz", locationId: "bldg-0001", capacityUnits: 12 });
    expect(manager.receive("inv", { goodsId: "rice", quantity: 10, unitCost: 24, sourceLocationId: "wh-1", atMinute: 0 }).ok).toBe(true);
    expect(manager.receive("inv", { goodsId: "rice", quantity: 5, unitCost: 24, sourceLocationId: "wh-1", atMinute: 0 })).toEqual({
      ok: false,
      reason: "capacity-exceeded",
      detail: "inv",
    });
  });

  it("blocks a receipt that would exceed the weight capacity", () => {
    const manager = new InventoryManager(catalog);
    manager.create({ id: "inv", ownerId: "biz", locationId: "bldg-0001", capacityKg: 10 });
    expect(manager.receive("inv", { goodsId: "timber", quantity: 6, unitCost: 32, sourceLocationId: "wh-1", atMinute: 0 }).ok).toBe(false);
    expect(manager.receive("inv", { goodsId: "timber", quantity: 5, unitCost: 32, sourceLocationId: "wh-1", atMinute: 0 }).ok).toBe(true);
  });

  it("reports headroom and load status", () => {
    const manager = new InventoryManager(catalog);
    const record = manager.create({ id: "inv", ownerId: "biz", locationId: "bldg-0001", capacityUnits: 20, capacityKg: 100 });
    manager.receive("inv", { goodsId: "rice", quantity: 18, unitCost: 24, sourceLocationId: "wh-1", atMinute: 0 });
    const load = storageLoadOf(record, catalog);
    expect(capacityHeadroom(record, load).units).toBe(2);
    expect(capacityStatus(record, load)).toBe("tight");
    manager.receive("inv", { goodsId: "rice", quantity: 2, unitCost: 24, sourceLocationId: "wh-1", atMinute: 0 });
    const full = storageLoadOf(record, catalog);
    expect(capacityStatus(record, full)).toBe("full");
  });

  it("moves stock between locations and keeps the batch cost", () => {
    const manager = new InventoryManager(catalog);
    manager.create({ id: "inv-wh", ownerId: "biz-warehouse", locationId: "bldg-0006" });
    manager.create({ id: "inv-shop", ownerId: "biz-shop", locationId: "bldg-0018", capacityUnits: 40 });
    manager.receive("inv-wh", { goodsId: "cloth", quantity: 6, unitCost: 116, sourceLocationId: "dock-004", atMinute: 0 });
    const moved = manager.transfer("inv-wh", "inv-shop", "cloth", 4, 90);
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    expect(moved.value.unitCost).toBe(116);
    expect(manager.quantityOf("inv-wh", "cloth")).toBe(2);
    expect(manager.quantityOf("inv-shop", "cloth")).toBe(4);
    expect(manager.snapshot("inv-shop")?.locationId).toBe("bldg-0018");
  });

  it("refuses a transfer into a full destination", () => {
    const manager = new InventoryManager(catalog);
    manager.create({ id: "inv-wh", ownerId: "biz-warehouse", locationId: "bldg-0006" });
    manager.create({ id: "inv-shop", ownerId: "biz-shop", locationId: "bldg-0018", capacityUnits: 2 });
    manager.receive("inv-wh", { goodsId: "cloth", quantity: 6, unitCost: 116, sourceLocationId: "dock-004", atMinute: 0 });
    const moved = manager.transfer("inv-wh", "inv-shop", "cloth", 4, 90);
    expect(moved).toEqual({ ok: false, reason: "capacity-exceeded", detail: "inv-shop" });
    expect(manager.quantityOf("inv-wh", "cloth")).toBe(6);
    expect(manager.quantityOf("inv-shop", "cloth")).toBe(0);
  });

  it("refuses a transfer without enough stock", () => {
    const manager = new InventoryManager(catalog);
    manager.create({ id: "inv-wh", ownerId: "biz-warehouse", locationId: "bldg-0006" });
    manager.create({ id: "inv-shop", ownerId: "biz-shop", locationId: "bldg-0018" });
    expect(manager.transfer("inv-wh", "inv-shop", "cloth", 2, 90)).toEqual({
      ok: false,
      reason: "insufficient-stock",
      detail: "cloth",
    });
  });
});
