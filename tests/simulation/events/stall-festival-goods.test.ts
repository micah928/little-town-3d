import { describe, expect, it } from "vitest";
import type { StallLayout } from "../../../src/simulation/events/stall-layout";
import { MarketStallSystem, type StallMerchant } from "../../../src/simulation/events/stall-system";
import type { CityEvent } from "../../../src/simulation/events/event-types";

function event(definitionId = "festival:dragon-boat"): CityEvent {
  return {
    id: "ev-1",
    definitionId,
    category: "festival",
    name: "端午",
    scheduledStart: 0,
    scheduledEnd: 600,
    status: "active",
    venueId: "water:race-course",
    capacity: 600,
    seed: "seed",
    postponeCount: 0,
    participants: 0,
  };
}

function merchant(businessId: string, goods: readonly { goodsId: string; units: number }[]): StallMerchant {
  return {
    businessId,
    businessType: "storefront",
    businessName: businessId,
    inventoryId: businessId + ":inv",
    goods,
  };
}

function layoutFor(venueId: string, count: number): StallLayout {
  return {
    venueId,
    requested: count,
    slots: Array.from({ length: count }, (_, index) => ({ index, x: index, z: 0, rotation: 0 })),
  };
}

describe("festival stall goods", () => {
  it("prefers merchants carrying the featured goods, even with small stock", () => {
    const merchants = [
      merchant("a-wine", [{ goodsId: "wine", units: 100 }]),
      merchant("b-zongzi", [{ goodsId: "wine", units: 100 }, { goodsId: "zongzi", units: 4 }]),
      merchant("c-mooncake", [{ goodsId: "mooncake", units: 3 }]),
      merchant("d-rice", [{ goodsId: "rice", units: 80 }]),
    ];
    const system = new MarketStallSystem({
      layoutFor,
      merchants: () => merchants,
      goodsForEvent: () => ["zongzi", "mooncake"],
    });
    system.sync([event()]);
    const stalls = system.all();
    expect(stalls).toHaveLength(4);
    expect(stalls.map((stall) => stall.businessId)).toEqual(["b-zongzi", "c-mooncake", "a-wine", "d-rice"]);
    expect(stalls[0]?.goodsId).toBe("zongzi");
    expect(stalls[0]?.units).toBe(4);
    expect(stalls[0]?.capacity).toBe(4);
    expect(stalls[1]?.goodsId).toBe("mooncake");
  });

  it("lays out every featured good a merchant actually carries", () => {
    const merchants = [
      merchant("b", [{ goodsId: "zongzi", units: 4 }, { goodsId: "mugwort-bundle", units: 3 }, { goodsId: "wine", units: 100 }]),
    ];
    const system = new MarketStallSystem({
      layoutFor,
      merchants: () => merchants,
      goodsForEvent: () => ["zongzi", "mugwort-bundle"],
    });
    system.sync([event()]);
    const [stall] = system.all();
    expect(stall?.goods.map((line) => line.goodsId)).toEqual(["zongzi", "mugwort-bundle"]);
    expect(stall?.goods.map((line) => line.units)).toEqual([4, 3]);
    expect(stall?.units).toBe(7);
    expect(stall?.capacity).toBe(7);
    expect(stall?.goodsId).toBe("zongzi");
  });

  it("falls back to the lead good of each merchant when nothing is featured", () => {
    const merchants = [
      merchant("a", [{ goodsId: "wine", units: 10 }]),
      merchant("b", [{ goodsId: "rice", units: 40 }, { goodsId: "salt", units: 1 }]),
    ];
    const system = new MarketStallSystem({ layoutFor, merchants: () => merchants });
    system.sync([event("market-day")]);
    expect(system.all().map((stall) => stall.goodsId)).toEqual(["rice", "wine"]);
  });
});
