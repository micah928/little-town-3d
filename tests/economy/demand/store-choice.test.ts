import { describe, expect, it } from "vitest";
import { chooseCandidate, scoreCandidate } from "../../../src/simulation/economy/demand/store-choice";
import { DEFAULT_DEMAND_WEIGHTS, type StoreCandidate } from "../../../src/simulation/economy/demand/demand-types";

function candidate(overrides: Partial<StoreCandidate> = {}): StoreCandidate {
  return {
    businessId: "biz-a",
    distance: 100,
    unitPrice: 50,
    available: 10,
    madeToOrder: false,
    preferred: false,
    ...overrides,
  };
}

describe("store choice", () => {
  it("scores a cheaper, closer shop higher", () => {
    const bounds = { maxPrice: 100, maxDistance: 200 };
    const close = scoreCandidate(candidate({ distance: 50, unitPrice: 40 }), DEFAULT_DEMAND_WEIGHTS, bounds);
    const far = scoreCandidate(candidate({ distance: 180, unitPrice: 90 }), DEFAULT_DEMAND_WEIGHTS, bounds);
    expect(close).toBeGreaterThan(far);
  });

  it("treats made-to-order as available without stock", () => {
    const bounds = { maxPrice: 60, maxDistance: 200 };
    const stocked = scoreCandidate(candidate(), DEFAULT_DEMAND_WEIGHTS, bounds);
    const empty = scoreCandidate(candidate({ available: 0 }), DEFAULT_DEMAND_WEIGHTS, bounds);
    const service = scoreCandidate(candidate({ available: 0, madeToOrder: true }), DEFAULT_DEMAND_WEIGHTS, bounds);
    expect(empty).toBeLessThan(stocked);
    expect(service).toBe(stocked);
  });

  it("rewards a shop the household already knows", () => {
    const bounds = { maxPrice: 100, maxDistance: 200 };
    const known = scoreCandidate(candidate({ preferred: true }), DEFAULT_DEMAND_WEIGHTS, bounds);
    const unknown = scoreCandidate(candidate(), DEFAULT_DEMAND_WEIGHTS, bounds);
    expect(known).toBeGreaterThan(unknown);
  });

  it("returns null when nothing sells the good", () => {
    expect(chooseCandidate([])).toBeNull();
  });

  it("breaks ties by walking distance", () => {
    const chosen = chooseCandidate([
      candidate({ businessId: "far", distance: 180 }),
      candidate({ businessId: "near", distance: 40 }),
    ]);
    expect(chosen?.businessId).toBe("near");
  });

  it("lets weights flip the decision", () => {
    const candidates = [
      candidate({ businessId: "cheap-far", distance: 200, unitPrice: 30 }),
      candidate({ businessId: "dear-near", distance: 10, unitPrice: 90 }),
    ];
    const walkFirst = chooseCandidate(candidates, { price: 0, walk: 1, availability: 0, preference: 0 });
    const priceFirst = chooseCandidate(candidates, { price: 1, walk: 0, availability: 0, preference: 0 });
    expect(walkFirst?.businessId).toBe("dear-near");
    expect(priceFirst?.businessId).toBe("cheap-far");
  });
});
