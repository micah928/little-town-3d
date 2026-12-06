import { describe, expect, it } from "vitest";
import { householdNeeds } from "../../../src/simulation/economy/demand/household-needs";

const base = { householdId: "hh-0001", memberCount: 4, employedCount: 2, seed: "little-town-001" };

describe("household needs", () => {
  it("always buys staples for the household", () => {
    const needs = householdNeeds({ ...base, dayIndex: 1 });
    const ids = needs.map((need) => need.goodsId);
    expect(ids).toContain("rice");
    expect(ids).toContain("vegetables");
    const rice = needs.find((need) => need.goodsId === "rice");
    expect(rice?.quantity).toBe(3);
    expect(rice?.priority).toBeGreaterThan(1);
  });

  it("scales the staple basket with household size", () => {
    const small = householdNeeds({ ...base, memberCount: 1, dayIndex: 1 });
    const large = householdNeeds({ ...base, memberCount: 7, dayIndex: 1 });
    const riceOf = (needs: { goodsId: string; quantity: number }[]) => needs.find((n) => n.goodsId === "rice")?.quantity ?? 0;
    expect(riceOf(large)).toBeGreaterThan(riceOf(small));
  });

  it("is deterministic for the same household and day", () => {
    const first = householdNeeds({ ...base, dayIndex: 12 });
    const second = householdNeeds({ ...base, dayIndex: 12 });
    expect(second).toEqual(first);
  });

  it("buys cloth once a week", () => {
    expect(householdNeeds({ ...base, dayIndex: 7 }).some((need) => need.goodsId === "cloth")).toBe(true);
    expect(householdNeeds({ ...base, dayIndex: 8 }).some((need) => need.goodsId === "cloth")).toBe(false);
  });

  it("buys fuel every fifth day", () => {
    expect(householdNeeds({ ...base, dayIndex: 5 }).some((need) => need.goodsId === "firewood")).toBe(true);
    expect(householdNeeds({ ...base, dayIndex: 6 }).some((need) => need.goodsId === "firewood")).toBe(false);
  });

  it("only buys tea when someone earns", () => {
    const idle = householdNeeds({ ...base, employedCount: 0, dayIndex: 3 });
    const working = householdNeeds({ ...base, employedCount: 1, dayIndex: 3 });
    expect(idle.some((need) => need.goodsId === "tea-leaf")).toBe(false);
    expect(working.some((need) => need.goodsId === "tea-leaf")).toBe(true);
  });

  it("adds at most one featured festival good without disturbing the daily basket", () => {
    const festivalGoods = [
      { goodsId: "zongzi", category: "food" as const },
      { goodsId: "mooncake", category: "food" as const },
    ];
    const plain = householdNeeds({ ...base, dayIndex: 12 });
    const featured = householdNeeds({ ...base, dayIndex: 12, festivalGoods });
    const seasonal = featured.filter((need) => need.goodsId === "zongzi" || need.goodsId === "mooncake");
    expect(seasonal.length).toBeLessThanOrEqual(1);
    expect(featured.filter((need) => need.reason === "festival purchase")).toEqual(seasonal);
    expect(seasonal[0]?.category).toBe("food");
    expect(featured.length - plain.length).toBe(seasonal.length);
  });

  it("lets a running festival reach some households but not every day", () => {
    const festivalGoods = [{ goodsId: "mooncake", category: "food" as const }];
    const days = Array.from({ length: 14 }, (_, index) => index + 1);
    const purchased = days.filter((dayIndex) =>
      householdNeeds({ ...base, dayIndex, festivalGoods }).some((need) => need.reason === "festival purchase"),
    );
    expect(purchased.length).toBeGreaterThan(0);
    expect(purchased.length).toBeLessThan(days.length);
  });
});
