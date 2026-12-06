import { describe, expect, it } from "vitest";
import { GOODS } from "../../../src/data/economy/goods";
import { GOODS_UNITS, GOODS_UNIT_LABELS, GOODS_CATEGORY_LABELS, goodsUnitLabel, isGoodsUnit } from "../../../src/simulation/economy/catalog/goods-types";

describe("goods units", () => {
  it("ships the eight documented units", () => {
    expect(GOODS_UNITS).toEqual(["piece", "jin", "dou", "pi", "bag", "basket", "portion", "barrel"]);
    for (const unit of GOODS_UNITS) expect(GOODS_UNIT_LABELS[unit]).toBeTruthy();
  });

  it("labels every category in Chinese", () => {
    expect(Object.keys(GOODS_CATEGORY_LABELS)).toHaveLength(7);
    for (const label of Object.values(GOODS_CATEGORY_LABELS)) expect(label.length).toBeGreaterThan(1);
  });

  it("only uses declared units in the price list", () => {
    for (const good of GOODS) {
      expect(isGoodsUnit(good.unit), good.id).toBe(true);
      expect(goodsUnitLabel(good.unit)).toBe(GOODS_UNIT_LABELS[good.unit]);
    }
    expect(isGoodsUnit("crate")).toBe(false);
  });

  it("uses measured units for staples and portions for services", () => {
    const units = new Set(GOODS.map((good) => good.unit));
    expect(units.has("dou")).toBe(true);
    expect(units.has("pi")).toBe(true);
    expect(units.has("portion")).toBe(true);
    expect(GOODS.find((good) => good.id === "meal")?.unit).toBe("portion");
  });
});
