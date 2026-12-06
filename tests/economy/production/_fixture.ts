import { GOODS } from "../../../src/data/economy/goods";
import { RECIPES } from "../../../src/data/economy/recipes";
import { GoodsCatalog } from "../../../src/simulation/economy/catalog/goods-catalog";
import { InventoryManager } from "../../../src/simulation/economy/inventory/inventory-manager";
import { RecipeBook } from "../../../src/simulation/economy/production/recipe-manager";
import { ProductionEngine } from "../../../src/simulation/economy/production/production-engine";
import type { EconomyBusiness } from "../../../src/simulation/economy/business/business-types";

export const catalog = new GoodsCatalog(GOODS);
export const recipes = new RecipeBook(RECIPES);

export function workspace(recipeIds: string[], stock: Record<string, number> = {}) {
  const inventories = new InventoryManager(catalog);
  const engine = new ProductionEngine({ catalog, recipes, inventories });
  const business: EconomyBusiness = {
    id: "biz-bldg-0005",
    buildingId: "bldg-0005",
    name: "王记木作",
    type: "workshop",
    trade: "carpenter",
    ownerResidentIds: [],
    staffResidentIds: [],
    openingHours: [{ openMinute: 450, closeMinute: 1080 }],
    capacity: 3,
    inventoryId: "inv:bldg-0005",
    accountId: "acc:business:biz-bldg-0005",
    productIds: [],
    recipeIds,
    restockRules: [],
    operatingState: "open",
    wholesale: false,
    locationId: "bldg-0005",
  };
  inventories.create({ id: business.inventoryId, ownerId: business.id, locationId: business.buildingId, capacityUnits: 400, capacityKg: 2000 });
  for (const [goodsId, quantity] of Object.entries(stock)) {
    inventories.receive(business.inventoryId, { goodsId, quantity, unitCost: 40, sourceLocationId: "wh-1", atMinute: 0 });
  }
  return { inventories, engine, business };
}
