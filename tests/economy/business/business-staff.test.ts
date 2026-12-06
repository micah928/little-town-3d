import { describe, expect, it } from "vitest";
import { staffIds, staffingLevel, staffOnDuty } from "../../../src/simulation/economy/business/business-staff";
import type { StaffPresence } from "../../../src/simulation/economy/business/business-staff";
import type { EconomyBusiness } from "../../../src/simulation/economy/business/business-types";

function business(): EconomyBusiness {
  return {
    id: "biz-bldg-0001",
    buildingId: "bldg-0001",
    name: "孙家酒楼",
    type: "restaurant",
    trade: "restaurant",
    ownerResidentIds: ["res-0001"],
    staffResidentIds: ["res-0002", "res-0003"],
    openingHours: [{ openMinute: 420, closeMinute: 1290 }],
    capacity: 3,
    inventoryId: "inv:biz-bldg-0001",
    accountId: "acc:business:biz-bldg-0001",
    productIds: ["meal"],
    recipeIds: [],
    restockRules: [],
    operatingState: "closed",
    wholesale: false,
    locationId: "bldg-0001",
  };
}

const presence = (...ids: string[]): StaffPresence => ({
  isAt: (residentId: string) => ids.includes(residentId),
});

describe("business staff", () => {
  it("counts owners and employees who are physically present", () => {
    expect(staffingLevel(business(), presence("res-0001", "res-0002"))).toBe(2);
    expect(staffOnDuty(business(), presence("res-0003"))).toBe(true);
  });

  it("is off duty when nobody is inside", () => {
    expect(staffingLevel(business(), presence())).toBe(0);
    expect(staffOnDuty(business(), presence("res-9999"))).toBe(false);
  });

  it("lists every worker once", () => {
    expect(staffIds(business())).toEqual(["res-0001", "res-0002", "res-0003"]);
  });
});
