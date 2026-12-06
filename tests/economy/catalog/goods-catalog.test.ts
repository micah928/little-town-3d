import { describe, expect, it } from "vitest";
import { GOODS } from "../../../src/data/economy/goods";
import { GoodsCatalog, goodsCatalogIssues } from "../../../src/simulation/economy/catalog/goods-catalog";
import type { GoodDefinition } from "../../../src/simulation/economy/catalog/goods-types";

const catalog = new GoodsCatalog(GOODS);

describe("goods catalog", () => {
  it("loads the full price list without issues", () => {
    expect(GOODS.length).toBeGreaterThanOrEqual(30);
    expect(GOODS.length).toBeLessThanOrEqual(50);
    expect(goodsCatalogIssues(GOODS)).toEqual([]);
    expect(catalog.size()).toBe(GOODS.length);
  });

  it("keeps ids unique and order stable", () => {
    const ids = GOODS.map((good) => good.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(catalog.ids()).toEqual(ids);
    const again = new GoodsCatalog(GOODS);
    expect(again.ids()).toEqual(ids);
  });

  it("covers every category with at least one good", () => {
    const categories = ["food", "drink", "textile", "medicine", "household", "material", "service"] as const;
    for (const category of categories) {
      expect(catalog.byCategory(category).length, category).toBeGreaterThan(0);
    }
  });

  it("marks services as unstoreable and weightless", () => {
    for (const good of catalog.byCategory("service")) {
      expect(good.storable).toBe(false);
      expect(good.freightType).toBeUndefined();
      expect(good.weightPerUnit).toBe(0);
    }
  });

  it("gives every storable good a stage-5 freight bucket", () => {
    for (const good of GOODS.filter((entry) => entry.storable)) {
      expect(good.freightType, good.id).toBeTruthy();
      expect(good.weightPerUnit).toBeGreaterThan(0);
    }
  });

  it("keeps prices as positive integers with wholesale below retail", () => {
    for (const good of GOODS) {
      expect(Number.isInteger(good.basePrice), good.id).toBe(true);
      expect(Number.isInteger(good.wholesalePrice), good.id).toBe(true);
      expect(good.basePrice).toBeGreaterThan(0);
      expect(good.wholesalePrice).toBeLessThanOrEqual(good.basePrice);
    }
  });

  it("requires shelf life for perishable goods", () => {
    for (const good of GOODS.filter((entry) => entry.perishable && entry.storable)) {
      expect(good.shelfLifeMinutes, good.id).toBeGreaterThan(0);
    }
  });

  it("rejects an invalid definition set", () => {
    const broken: GoodDefinition[] = [
      { ...GOODS[0]!, id: "dup" },
      { ...GOODS[1]!, id: "dup" },
      { ...GOODS[2]!, id: "no-freight", freightType: undefined, storable: true },
      { ...GOODS[3]!, id: "bad-price", basePrice: -5 },
    ];
    const issues = goodsCatalogIssues(broken);
    const ids = issues.map((issue) => issue.goodsId);
    expect(ids).toContain("dup");
    expect(ids).toContain("no-freight");
    expect(ids).toContain("bad-price");
    expect(() => new GoodsCatalog(broken)).toThrow(/goods catalog invalid/);
  });

  it("looks goods up by id", () => {
    expect(catalog.require("rice").name).toBe("稻米");
    expect(catalog.get("missing")).toBeUndefined();
    expect(catalog.has("meal")).toBe(true);
  });
});
