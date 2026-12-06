import { describe, expect, it } from "vitest";
import { GOODS } from "../../../src/data/economy/goods";
import { GoodsCatalog } from "../../../src/simulation/economy/catalog/goods-catalog";
import { DEFAULT_PRICE_RULES, PriceManager } from "../../../src/simulation/economy/market/price-manager";

const catalog = new GoodsCatalog(GOODS);
const prices = new PriceManager(catalog);

describe("price manager", () => {
  it("uses the trade markup from the preset table", () => {
    expect(prices.markupFor("teahouse")).toBe(1.8);
    expect(prices.markupFor("grocery")).toBe(1.3);
    expect(prices.markupFor("warehouse")).toBe(1.12);
  });

  it("rounds to an integer number of 文", () => {
    const price = prices.priceFor({ trade: "grocery", goodsId: "rice", costBasis: 17, stockState: "normal" });
    expect(Number.isInteger(price)).toBe(true);
    expect(price).toBe(22);
  });

  it("charges more when stock is scarce", () => {
    const normal = prices.priceFor({ trade: "grocery", goodsId: "rice", costBasis: 100, stockState: "normal" });
    const low = prices.priceFor({ trade: "grocery", goodsId: "rice", costBasis: 100, stockState: "low" });
    const empty = prices.priceFor({ trade: "grocery", goodsId: "rice", costBasis: 100, stockState: "out_of_stock" });
    expect(normal).toBe(130);
    expect(low).toBe(143);
    expect(empty).toBe(150);
    expect(empty).toBeLessThanOrEqual(Math.ceil(normal * (1 + DEFAULT_PRICE_RULES.maxAdjust)));
  });

  it("clamps the scarcity adjustment", () => {
    const tight = new PriceManager(catalog, {
      maxAdjust: 0.05,
      scarcity: { abundant: 1, normal: 1, low: 1.1, out_of_stock: 2 },
    });
    expect(tight.adjustFor("out_of_stock")).toBe(1.05);
    expect(tight.adjustFor("low")).toBe(1.05);
  });

  it("never returns a price below one 文", () => {
    const free = new PriceManager(catalog, { markupByTrade: { grocery: 0 }, defaultMarkup: 0 });
    expect(free.priceFor({ trade: "grocery", goodsId: "water", costBasis: 0, stockState: "abundant" })).toBe(1);
  });

  it("classifies stock levels", () => {
    expect(prices.stockState(100, 100)).toBe("abundant");
    expect(prices.stockState(60, 100)).toBe("abundant");
    expect(prices.stockState(30, 100)).toBe("normal");
    expect(prices.stockState(10, 100)).toBe("low");
    expect(prices.stockState(0, 100)).toBe("out_of_stock");
  });

  it("quotes wholesale prices from the catalog", () => {
    const cloth = GOODS.find((good) => good.id === "cloth");
    expect(cloth).toBeDefined();
    expect(prices.wholesalePriceFor("cloth")).toBe(cloth?.wholesalePrice);
    expect(prices.wholesalePriceFor("cloth")).toBeLessThanOrEqual(cloth?.basePrice ?? 0);
    expect(prices.wholesalePriceFor("unknown-good")).toBe(1);
  });

  it("exposes a copy of its rules", () => {
    const snapshot = prices.rulesSnapshot();
    snapshot.defaultMarkup = 99;
    expect(prices.rulesSnapshot().defaultMarkup).toBe(DEFAULT_PRICE_RULES.defaultMarkup);
  });
});
