import { describe, expect, it } from "vitest";
import { GOODS, GOODS_BY_ID } from "../../../src/data/economy/goods";
import { RECIPES } from "../../../src/data/economy/recipes";
import { TRADE_PRESETS } from "../../../src/data/economy/business-presets";
import { FESTIVALS } from "../../../src/simulation/calendar/festival-catalog";
import { festivalMarketGoods } from "../../../src/simulation/events/festival-presentation";

const RECIPE_BY_ID = new Map(RECIPES.map((recipe) => [recipe.id, recipe]));
const WAREHOUSE = TRADE_PRESETS.find((preset) => preset.kind === "warehouse");

describe("festival goods catalog", () => {
  it("keeps every goods, recipe and preset reference resolved", () => {
    for (const recipe of RECIPES) {
      expect(GOODS_BY_ID.has(recipe.outputGoodsId), recipe.id).toBe(true);
      for (const input of recipe.inputGoods) expect(GOODS_BY_ID.has(input.goodsId), recipe.id).toBe(true);
    }
    for (const preset of TRADE_PRESETS) {
      for (const goodsId of preset.productIds) expect(GOODS_BY_ID.has(goodsId), preset.kind).toBe(true);
      for (const rule of preset.restock) expect(GOODS_BY_ID.has(rule.goodsId), preset.kind).toBe(true);
      for (const recipeId of preset.recipeIds) {
        const recipe = RECIPE_BY_ID.get(recipeId);
        expect(recipe, preset.kind).toBeDefined();
        expect(preset.productIds, preset.kind).toContain(recipe!.outputGoodsId);
      }
    }
  });

  it("sends every storable good through the warehouse", () => {
    expect(WAREHOUSE).toBeDefined();
    const stocked = new Set(WAREHOUSE!.productIds);
    const restocked = new Set(WAREHOUSE!.restock.map((rule) => rule.goodsId));
    for (const good of GOODS.filter((candidate) => candidate.storable)) {
      expect(stocked.has(good.id), good.id).toBe(true);
      expect(restocked.has(good.id), good.id).toBe(true);
    }
  });

  it("features only real storable goods that the warehouse can supply", () => {
    const stocked = new Set(WAREHOUSE!.productIds);
    const featured = FESTIVALS.filter((festival) => festivalMarketGoods("festival:" + festival.id).length > 0);
    expect(featured.map((festival) => festival.id)).toEqual(
      expect.arrayContaining(["new-years-eve", "new-year", "lantern-festival", "dragon-boat", "mid-autumn"]),
    );
    for (const festival of featured) {
      for (const goodsId of festivalMarketGoods("festival:" + festival.id)) {
        const good = GOODS_BY_ID.get(goodsId);
        expect(good, festival.id + ":" + goodsId).toBeDefined();
        expect(good!.storable, goodsId).toBe(true);
        expect(stocked.has(goodsId), goodsId).toBe(true);
      }
    }
  });
});
