import type { ProductionRecipe } from "./production-types";

export interface RecipeIssue {
  recipeId: string;
  message: string;
}

export class RecipeBook {
  private readonly byId = new Map<string, ProductionRecipe>();
  private readonly byOutput = new Map<string, ProductionRecipe[]>();

  constructor(recipes: readonly ProductionRecipe[]) {
    const issues = recipeIssues(recipes);
    if (issues.length > 0) {
      throw new Error("recipes invalid: " + issues.map((issue) => issue.recipeId + ": " + issue.message).join("; "));
    }
    for (const recipe of recipes) {
      this.byId.set(recipe.id, recipe);
      const list = this.byOutput.get(recipe.outputGoodsId) ?? [];
      list.push(recipe);
      this.byOutput.set(recipe.outputGoodsId, list);
    }
  }

  get(id: string): ProductionRecipe | undefined {
    return this.byId.get(id);
  }

  all(): readonly ProductionRecipe[] {
    return [...this.byId.values()];
  }

  ids(): string[] {
    return [...this.byId.keys()];
  }

  forOutput(goodsId: string): ProductionRecipe[] {
    return [...(this.byOutput.get(goodsId) ?? [])];
  }

  forBusiness(businessId: string): ProductionRecipe[] {
    return this.all().filter((recipe) => recipe.businessId === undefined || recipe.businessId === businessId);
  }

  size(): number {
    return this.byId.size;
  }
}

export function recipeIssues(recipes: readonly ProductionRecipe[]): RecipeIssue[] {
  const issues: RecipeIssue[] = [];
  const seen = new Set<string>();
  for (const recipe of recipes) {
    if (!recipe.id) {
      issues.push({ recipeId: "(empty)", message: "missing id" });
      continue;
    }
    if (seen.has(recipe.id)) issues.push({ recipeId: recipe.id, message: "duplicate id" });
    seen.add(recipe.id);
    if (!(recipe.outputQuantity > 0) || !Number.isInteger(recipe.outputQuantity)) {
      issues.push({ recipeId: recipe.id, message: "outputQuantity must be a positive integer" });
    }
    if (!(recipe.productionMinutes > 0)) issues.push({ recipeId: recipe.id, message: "productionMinutes must be positive" });
    if (recipe.inputGoods.length === 0) issues.push({ recipeId: recipe.id, message: "recipe has no inputs" });
    const inputs = new Set<string>();
    for (const input of recipe.inputGoods) {
      if (inputs.has(input.goodsId)) issues.push({ recipeId: recipe.id, message: "duplicate input " + input.goodsId });
      inputs.add(input.goodsId);
      if (!(input.quantity > 0) || !Number.isInteger(input.quantity)) {
        issues.push({ recipeId: recipe.id, message: "input quantity must be a positive integer: " + input.goodsId });
      }
    }
    if (inputs.has(recipe.outputGoodsId)) issues.push({ recipeId: recipe.id, message: "output also an input" });
  }
  return issues;
}
