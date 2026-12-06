import type { TownWorld } from "../../../world/types";
import type { Storefront } from "../../../world/types/historical";
import type { Business } from "../../occupations/business-types";
import type { TownSimulationWorld } from "../../population-world";
import type { GoodsCatalog } from "../catalog/goods-catalog";
import type { InventoryManager } from "../inventory/inventory-manager";
import type { AccountManager } from "../finance/account-manager";
import type { RecipeBook } from "../production/recipe-manager";
import type { BusinessOperatingState, EconomyBusiness, TradeKind } from "./business-types";
import { tradePreset } from "../../../data/economy/business-presets";
import type { TradePreset } from "../../../data/economy/business-presets";

export interface EconomyBusinessBuildInput {
  town: TownWorld;
  world: TownSimulationWorld;
  catalog: GoodsCatalog;
  recipes: RecipeBook;
  inventories: InventoryManager;
  accounts: AccountManager;
  /** Account that issues opening capital and is paid for the opening stock. */
  operatorAccountId: string;
  atMinute: number;
  loadingZoneByOwner?: Map<string, string>;
  initialStockFactor?: number;
}

export interface EconomyBusinessBuildResult {
  businesses: EconomyBusiness[];
  capitalIssued: number;
  openingStockUnits: number;
  openingStockValue: number;
}

/** Maps a stage-3 business plus its signage to the finer trade classification. */
export function tradeForBusiness(business: Business, shop: Storefront | undefined): TradeKind {
  if (business.type === "warehouse") return "warehouse";
  if (business.type === "workshop") return shop?.mark === "车" ? "cart-workshop" : "carpenter";
  if (business.type === "inn") return "inn";
  if (business.type === "pharmacy") return "pharmacy";
  if (business.type === "restaurant") return "restaurant";
  if (business.type === "teahouse") return "teahouse";
  const kind = shop?.kind;
  if (kind === "cloth") return "cloth-shop";
  if (kind === "incense") return "incense-shop";
  if (kind === "grocery") return "grocery";
  if (kind === "food") return "food-shop";
  if (kind === "wine") return "wine-shop";
  return "grocery";
}

/**
 * Creates the economy record for every stage-3 business: inventory, account, offers and
 * sourcing rules. Opening stock is bought from the operator account at wholesale price so
 * no money or goods appear from nowhere.
 */
export function buildEconomyBusinesses(input: EconomyBusinessBuildInput): EconomyBusinessBuildResult {
  const shopByBuilding = new Map<string, Storefront>();
  for (const shop of input.town.shops ?? []) shopByBuilding.set(shop.buildingId, shop);
  const businesses: EconomyBusiness[] = [];
  let capitalIssued = 0;
  let openingStockUnits = 0;
  let openingStockValue = 0;
  const factor = input.initialStockFactor ?? 0.55;

  for (const source of input.world.businesses) {
    const preset = tradePreset(tradeForBusiness(source, shopByBuilding.get(source.buildingId)));
    const inventoryId = "inv:" + source.id;
    input.inventories.create({
      id: inventoryId,
      ownerId: source.id,
      locationId: source.buildingId,
      capacityUnits: preset.capacityUnits,
      capacityKg: preset.capacityKg,
    });
    const account = input.accounts.open({
      ownerId: source.id,
      ownerType: preset.wholesale ? "warehouse" : "business",
    });
    const capital = input.accounts.transfer({
      fromAccountId: input.operatorAccountId,
      toAccountId: account.id,
      amount: preset.capital,
      category: "capital",
      transactionId: "opening:" + source.id,
      atMinute: input.atMinute,
      description: "开业本钱 " + source.name,
    });
    if (capital.ok) capitalIssued += preset.capital;

    const business: EconomyBusiness = {
      id: source.id,
      buildingId: source.buildingId,
      name: source.name,
      type: source.type,
      trade: preset.kind,
      ownerResidentIds: [...source.ownerIds],
      staffResidentIds: [...source.employeeIds],
      openingHours: source.openingHours.map((interval) => ({ ...interval })),
      capacity: source.capacity,
      inventoryId,
      accountId: account.id,
      productIds: [...preset.productIds],
      recipeIds: [...preset.recipeIds],
      restockRules: preset.restock.map((rule) => ({ ...rule })),
      operatingState: "closed" as BusinessOperatingState,
      wholesale: preset.wholesale,
      locationId: source.buildingId,
    };
    const zone = input.loadingZoneByOwner?.get(source.buildingId);
    if (zone) business.loadingZoneId = zone;

    const stocked = stockOpeningShelves(business, preset, input, factor);
    openingStockUnits += stocked.units;
    openingStockValue += stocked.value;
    businesses.push(business);
  }
  return { businesses, capitalIssued, openingStockUnits, openingStockValue };
}

function stockOpeningShelves(
  business: EconomyBusiness,
  preset: TradePreset,
  input: EconomyBusinessBuildInput,
  factor: number,
): { units: number; value: number } {
  let units = 0;
  let value = 0;
  const plan: { goodsId: string; quantity: number; unitCost: number }[] = [];
  let totalCost = 0;
  for (const rule of preset.restock) {
    const quantity = Math.max(1, Math.round(rule.targetStock * factor));
    const good = input.catalog.get(rule.goodsId);
    if (!good) continue;
    plan.push({ goodsId: rule.goodsId, quantity, unitCost: good.wholesalePrice });
    totalCost += good.wholesalePrice * quantity;
  }
  if (plan.length === 0) return { units, value };
  const balance = input.accounts.balanceOf(business.accountId);
  const scale = totalCost > 0 && totalCost > balance ? Math.max(0, balance / totalCost) : 1;
  for (const entry of plan) {
    const quantity = Math.floor(entry.quantity * scale);
    if (quantity <= 0) continue;
    const cost = quantity * entry.unitCost;
    const paid = input.accounts.transfer({
      fromAccountId: business.accountId,
      toAccountId: input.operatorAccountId,
      amount: cost,
      category: "procurement",
      transactionId: "opening-stock:" + business.id + ":" + entry.goodsId,
      atMinute: input.atMinute,
      description: "开店铺货 " + entry.goodsId,
    });
    if (!paid.ok) continue;
    const received = input.inventories.receive(business.inventoryId, {
      goodsId: entry.goodsId,
      quantity,
      unitCost: entry.unitCost,
      sourceLocationId: "operator-warehouse",
      atMinute: input.atMinute,
    });
    if (!received.ok) {
      input.accounts.transfer({
        fromAccountId: input.operatorAccountId,
        toAccountId: business.accountId,
        amount: cost,
        category: "procurement",
        transactionId: "opening-stock-refund:" + business.id + ":" + entry.goodsId,
        atMinute: input.atMinute,
        description: "铺货失败退款 " + entry.goodsId,
      });
      continue;
    }
    units += quantity;
    value += cost;
  }
  return { units, value };
}
