import { describe, expect, it } from "vitest";
import { GOODS } from "../../../src/data/economy/goods";
import { GoodsCatalog } from "../../../src/simulation/economy/catalog/goods-catalog";
import { InventoryManager } from "../../../src/simulation/economy/inventory/inventory-manager";

const catalog = new GoodsCatalog(GOODS);

function shopWithStock(): InventoryManager {
  const manager = new InventoryManager(catalog);
  manager.create({ id: "inv-shop", ownerId: "biz-shop", locationId: "bldg-0003" });
  return manager;
}

describe("inventory lots", () => {
  it("keeps batch provenance", () => {
    const manager = shopWithStock();
    const result = manager.receive("inv-shop", {
      goodsId: "rice",
      quantity: 8,
      unitCost: 24,
      sourceLocationId: "wh-bldg-0006",
      atMinute: 420,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.receivedAt).toBe(420);
    expect(result.value.sourceLocationId).toBe("wh-bldg-0006");
    expect(result.value.expiresAt).toBeUndefined();
    expect(manager.snapshot("inv-shop")?.lots).toHaveLength(1);
  });

  it("stamps an expiry from the catalog shelf life", () => {
    const manager = shopWithStock();
    manager.receive("inv-shop", { goodsId: "pork", quantity: 5, unitCost: 34, sourceLocationId: "dock-002", atMinute: 100 });
    const lot = manager.snapshot("inv-shop")?.lots[0];
    expect(lot?.expiresAt).toBe(100 + 1440);
  });

  it("writes off only expired batches", () => {
    const manager = shopWithStock();
    manager.receive("inv-shop", { goodsId: "pork", quantity: 5, unitCost: 34, sourceLocationId: "dock-002", atMinute: 0 });
    manager.receive("inv-shop", { goodsId: "rice", quantity: 10, unitCost: 24, sourceLocationId: "wh-1", atMinute: 0 });
    const written = manager.writeOffExpired(1441);
    expect(written).toHaveLength(1);
    expect(written[0]?.goodsId).toBe("pork");
    expect(manager.quantityOf("inv-shop", "pork")).toBe(0);
    expect(manager.quantityOf("inv-shop", "rice")).toBe(10);
    expect(manager.writeOffExpired(1441)).toHaveLength(0);
  });

  it("drops consumed lots from the snapshot", () => {
    const manager = shopWithStock();
    manager.receive("inv-shop", { goodsId: "rice", quantity: 4, unitCost: 20, sourceLocationId: "wh-1", atMinute: 0 });
    manager.receive("inv-shop", { goodsId: "rice", quantity: 4, unitCost: 30, sourceLocationId: "wh-1", atMinute: 5 });
    manager.withdraw("inv-shop", "rice", 4);
    const lots = manager.snapshot("inv-shop")?.lots ?? [];
    expect(lots).toHaveLength(1);
    expect(lots[0]?.unitCost).toBe(30);
  });

  it("rounds the FIFO unit cost to whole 文", () => {
    const manager = shopWithStock();
    manager.receive("inv-shop", { goodsId: "iron", quantity: 3, unitCost: 50, sourceLocationId: "wh-1", atMinute: 0 });
    manager.receive("inv-shop", { goodsId: "iron", quantity: 3, unitCost: 60, sourceLocationId: "wh-1", atMinute: 1 });
    const removed = manager.withdraw("inv-shop", "iron", 4);
    expect(removed.ok).toBe(true);
    if (!removed.ok) return;
    expect(Number.isInteger(removed.value.unitCost)).toBe(true);
    expect(removed.value.unitCost).toBe(53);
  });
});
