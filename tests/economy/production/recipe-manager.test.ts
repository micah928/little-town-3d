import { describe, expect, it } from "vitest";
import { RECIPES } from "../../../src/data/economy/recipes";
import { RecipeBook, recipeIssues } from "../../../src/simulation/economy/production/recipe-manager";
import type { ProductionRecipe } from "../../../src/simulation/economy/production/production-types";

const book = new RecipeBook(RECIPES);

describe("recipe book", () => {
  it("loads the shipped recipes without issues", () => {
    expect(RECIPES.length).toBeGreaterThanOrEqual(6);
    expect(recipeIssues(RECIPES)).toEqual([]);
    expect(book.size()).toBe(RECIPES.length);
  });

  it("finds recipes by output good", () => {
    const meals = book.forOutput("meal");
    expect(meals.map((recipe) => recipe.id).sort()).toEqual(["recipe-inn-kitchen", "recipe-restaurant-meal"]);
    expect(book.forOutput("unknown-good")).toEqual([]);
  });

  it("offers global recipes to every business", () => {
    expect(book.forBusiness("biz-bldg-0001").length).toBe(RECIPES.length);
  });

  it("rejects malformed recipes on construction", () => {
    const bad: ProductionRecipe = {
      id: "recipe-bad",
      outputGoodsId: "meal",
      outputQuantity: 0,
      inputGoods: [],
      productionMinutes: 0,
    };
    expect(() => new RecipeBook([bad])).toThrow(/recipes invalid/);
  });

  it("collects every validation issue", () => {
    const duplicate: ProductionRecipe = {
      id: "recipe-restaurant-meal",
      outputGoodsId: "meal",
      outputQuantity: 2,
      inputGoods: [{ goodsId: "meal", quantity: 1 }],
      productionMinutes: 10,
    };
    const issues = recipeIssues([...RECIPES, duplicate]);
    const messages = issues.map((issue) => issue.message);
    expect(messages).toContain("duplicate id");
    expect(messages).toContain("output also an input");
  });
});
