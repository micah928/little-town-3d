import { describe, expect, it } from "vitest";
import { planRestock } from "../../../src/simulation/economy/procurement/restock-planner";
import { workspace } from "./_fixture";

describe("restock planner", () => {
  it("proposes a top-up once stock falls under the safety level", () => {
    const { inventories, shop, suppliers } = workspace();

    const proposals = planRestock(shop, inventories, suppliers);

    expect(proposals).toHaveLength(1);
    const proposal = proposals[0]!;
    expect(proposal.goodsId).toBe("cloth");
    expect(proposal.available).toBe(2);
    expect(proposal.quantity).toBe(8);
    expect(proposal.supplierId).toBe("wh-1");
    expect(proposal.totalCost).toBe(proposal.unitCost * 8);
  });

  it("keeps quiet while the shelf is above the safety level", () => {
    const { inventories, shop, suppliers } = workspace();
    inventories.receive(shop.inventoryId, { goodsId: "cloth", quantity: 6, unitCost: 100, sourceLocationId: "wh-1", atMinute: 0 });

    expect(planRestock(shop, inventories, suppliers)).toEqual([]);
  });

  it("never raises orders for wholesale businesses", () => {
    const { inventories, warehouse, suppliers } = workspace();
    expect(planRestock(warehouse, inventories, suppliers)).toEqual([]);
  });

  it("skips rules for goods the shop does not sell", () => {
    const { inventories, shop, suppliers } = workspace();
    shop.productIds = ["silk"];

    expect(planRestock(shop, inventories, suppliers)).toEqual([]);
  });

  it("skips goods no supplier actually holds", () => {
    const { inventories, shop, warehouse, suppliers } = workspace();
    inventories.withdraw(warehouse.inventoryId, "cloth", 20);

    expect(planRestock(shop, inventories, suppliers)).toEqual([]);
  });
});