import { describe, expect, it } from "vitest";
import { workspace } from "./_fixture";

describe("workshop production", () => {
  it("turns timber into wooden ware and consumes the material", () => {
    const { inventories, engine, business } = workspace(["recipe-carpenter-wooden-ware"], { timber: 12 });
    const started = engine.start({ business, recipeId: "recipe-carpenter-wooden-ware", quantity: 6, atMinute: 480, workerOnDuty: true });
    expect(started.ok).toBe(true);
    const order = started.value!;
    expect(order.status).toBe("processing");
    expect(inventories.availableOf(business.inventoryId, "timber")).toBe(8);
    expect(inventories.quantityOf(business.inventoryId, "timber")).toBe(12);

    expect(engine.advance(500)).toHaveLength(0);
    const finished = engine.advance(540);
    expect(finished).toHaveLength(1);
    expect(finished[0].status).toBe("completed");
    expect(inventories.quantityOf(business.inventoryId, "timber")).toBe(8);
    expect(inventories.quantityOf(business.inventoryId, "wooden-ware")).toBe(6);
    expect(inventories.availableOf(business.inventoryId, "timber")).toBe(8);
    expect(engine.summary()).toMatchObject({ started: 1, completed: 1, unitsProduced: 6, materialsConsumed: 4 });
  });

  it("rounds a partial run up to whole recipes", () => {
    const { inventories, engine, business } = workspace(["recipe-carpenter-wooden-ware"], { timber: 12 });
    const started = engine.start({ business, recipeId: "recipe-carpenter-wooden-ware", quantity: 4, atMinute: 480, workerOnDuty: true });
    expect(started.value?.outputQuantity).toBe(6);
    engine.advance(540);
    expect(inventories.quantityOf(business.inventoryId, "wooden-ware")).toBe(6);
  });

  it("refuses to start without materials and leaves no reservation behind", () => {
    const { inventories, engine, business } = workspace(["recipe-carpenter-wooden-ware"], { timber: 2 });
    const started = engine.start({ business, recipeId: "recipe-carpenter-wooden-ware", quantity: 6, atMinute: 480, workerOnDuty: true });
    expect(started.ok).toBe(false);
    expect(started.reason).toBe("missing-inputs");
    expect(inventories.availableOf(business.inventoryId, "timber")).toBe(2);
    expect(engine.active()).toHaveLength(0);
    expect(engine.advance(600)).toHaveLength(0);
  });

  it("needs a worker on duty and an open shop", () => {
    const { engine, business } = workspace(["recipe-carpenter-wooden-ware"], { timber: 12 });
    const idle = engine.start({ business, recipeId: "recipe-carpenter-wooden-ware", quantity: 6, atMinute: 480, workerOnDuty: false });
    expect(idle.reason).toBe("no-worker");
    const shut = engine.start({
      business: { ...business, operatingState: "closed" },
      recipeId: "recipe-carpenter-wooden-ware",
      quantity: 6,
      atMinute: 480,
      workerOnDuty: true,
    });
    expect(shut.reason).toBe("closed");
  });

  it("rejects a recipe the business does not own", () => {
    const { engine, business } = workspace([], { timber: 12 });
    const result = engine.start({ business, recipeId: "recipe-carpenter-wooden-ware", quantity: 6, atMinute: 480, workerOnDuty: true });
    expect(result.reason).toBe("unknown-recipe");
  });

  it("cannot complete the same order twice", () => {
    const { inventories, engine, business } = workspace(["recipe-carpenter-wooden-ware"], { timber: 12 });
    const order = engine.start({ business, recipeId: "recipe-carpenter-wooden-ware", quantity: 6, atMinute: 480, workerOnDuty: true });
    expect(engine.advance(540)).toHaveLength(1);
    expect(engine.advance(600)).toHaveLength(0);
    expect(inventories.quantityOf(business.inventoryId, "wooden-ware")).toBe(6);
    expect(engine.get(order.value!.id)?.status).toBe("completed");
  });

  it("releases reserved materials when an order is cancelled", () => {
    const { inventories, engine, business } = workspace(["recipe-carpenter-wooden-ware"], { timber: 12 });
    const order = engine.start({ business, recipeId: "recipe-carpenter-wooden-ware", quantity: 6, atMinute: 480, workerOnDuty: true });
    expect(inventories.availableOf(business.inventoryId, "timber")).toBe(8);
    const cancelled = engine.cancel(order.value!.id, 490, "workshop cleared");
    expect(cancelled?.status).toBe("cancelled");
    expect(inventories.availableOf(business.inventoryId, "timber")).toBe(12);
    expect(engine.advance(600)).toHaveLength(0);
    expect(engine.summary().cancelled).toBe(1);
  });
});
