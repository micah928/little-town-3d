import { describe, expect, it } from "vitest";
import { isTrading, resolveOperatingState, updateOperatingStates } from "../../../src/simulation/economy/business/business-operations";
import type { OperatingContext } from "../../../src/simulation/economy/business/business-operations";
import type { EconomyBusiness } from "../../../src/simulation/economy/business/business-types";

function business(): EconomyBusiness {
  return {
    id: "biz-bldg-0002",
    buildingId: "bldg-0002",
    name: "张家茶坊",
    type: "teahouse",
    trade: "teahouse",
    ownerResidentIds: ["res-0010"],
    staffResidentIds: [],
    openingHours: [{ openMinute: 390, closeMinute: 1260 }],
    capacity: 2,
    inventoryId: "inv:biz-bldg-0002",
    accountId: "acc:business:biz-bldg-0002",
    productIds: ["tea-service"],
    recipeIds: [],
    restockRules: [],
    operatingState: "closed",
    wholesale: false,
    locationId: "bldg-0002",
  };
}

function context(overrides: Partial<OperatingContext> = {}): OperatingContext {
  return {
    minuteOfDay: 600,
    presence: { isAt: () => true },
    stockOf: () => 10,
    canProduce: () => false,
    ...overrides,
  };
}

describe("business operating state", () => {
  it("is closed outside the posted hours", () => {
    expect(resolveOperatingState(business(), context({ minuteOfDay: 300 }))).toBe("closed");
  });

  it("is closing within half an hour of opening", () => {
    expect(resolveOperatingState(business(), context({ minuteOfDay: 380 }))).toBe("closing");
  });

  it("is paused when the operator paused the shop", () => {
    expect(resolveOperatingState(business(), context({ paused: true }))).toBe("paused");
  });

  it("prepares when the hours are open but nobody is inside", () => {
    expect(resolveOperatingState(business(), context({ presence: { isAt: () => false } }))).toBe("preparing");
  });

  it("reports out of stock when nothing can be sold", () => {
    const state = resolveOperatingState(business(), context({ stockOf: () => 0, canProduce: () => false }));
    expect(state).toBe("out_of_stock");
  });

  it("trades when staffed and stocked, or able to cook to order", () => {
    expect(resolveOperatingState(business(), context())).toBe("open");
    expect(resolveOperatingState(business(), context({ stockOf: () => 0, canProduce: () => true }))).toBe("open");
    expect(isTrading({ ...business(), operatingState: "open" })).toBe(true);
    expect(isTrading({ ...business(), operatingState: "preparing" })).toBe(false);
  });

  it("updates a whole street from one context factory", () => {
    const shops = [business(), business()];
    updateOperatingStates(shops, () => context());
    expect(shops.map((shop) => shop.operatingState)).toEqual(["open", "open"]);
  });
});
