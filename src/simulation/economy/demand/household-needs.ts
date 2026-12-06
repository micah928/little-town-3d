import { seededRandom } from "../../../core/random";
import type { GoodsCategory } from "../catalog/goods-types";
import type { ShoppingNeed } from "./demand-types";

export interface HouseholdNeedInput {
  householdId: string;
  memberCount: number;
  employedCount: number;
  dayIndex: number;
  seed: string;
  /** Goods featured by a running festival; at most one becomes a household errand. */
  festivalGoods?: readonly { goodsId: string; category: GoodsCategory }[];
}

/**
 * Daily household demand. Quantities are simulation parameters chosen so one
 * family buys a basket a day; they are not historical rations.
 */
export function householdNeeds(input: HouseholdNeedInput): ShoppingNeed[] {
  const random = seededRandom(`${input.seed}:need:${input.householdId}:${input.dayIndex}`);
  const members = Math.max(1, input.memberCount);
  const needs: ShoppingNeed[] = [];

  needs.push({ goodsId: "rice", category: "food", quantity: Math.ceil(members * 0.7), priority: 3, reason: "household staple" });
  needs.push({ goodsId: "vegetables", category: "food", quantity: Math.ceil(members * 0.5), priority: 2, reason: "daily greens" });

  if (random() < 0.45) {
    needs.push({ goodsId: "pork", category: "food", quantity: 1, priority: 2, reason: "meat for the pot" });
  }
  if (random() < 0.3) {
    needs.push({ goodsId: "fish", category: "food", quantity: 1, priority: 2, reason: "river fish" });
  }
  if (input.employedCount > 0 && input.dayIndex % 3 === 0) {
    needs.push({ goodsId: "tea-leaf", category: "drink", quantity: 1, priority: 1, reason: "tea for guests" });
  }
  if (random() < 0.22 || input.dayIndex % 7 === 0) {
    needs.push({ goodsId: "cloth", category: "textile", quantity: 1, priority: 1, reason: "cloth for clothes" });
  }
  if (input.dayIndex % 5 === 0) {
    needs.push({ goodsId: "firewood", category: "material", quantity: 2, priority: 2, reason: "cooking fuel" });
  }
  // Meals, tea and wine are bought as services: a family eats out or sends for a pot of tea.
  if (random() < 0.32) {
    needs.push({ goodsId: "meal", category: "service", quantity: 1 + Math.floor(random() * 2), priority: 1, reason: "a meal in the ward" });
  }
  if (random() < 0.36) {
    needs.push({ goodsId: "tea-service", category: "service", quantity: 1, priority: 1, reason: "tea at the teahouse" });
  }
  if (input.employedCount > 0 && random() < 0.22) {
    needs.push({ goodsId: "wine", category: "drink", quantity: 1, priority: 1, reason: "wine for the evening" });
  }
  if (random() < 0.18) {
    needs.push({ goodsId: "medicine", category: "medicine", quantity: 1, priority: 2, reason: "a remedy at home" });
  }
  if (random() < 0.14) {
    needs.push({ goodsId: "wooden-ware", category: "household", quantity: 1, priority: 1, reason: "a household vessel" });
  }
  if (random() < 0.16) {
    needs.push({ goodsId: "incense", category: "household", quantity: 1, priority: 1, reason: "incense for the shrine" });
  }
  if (input.dayIndex % 9 === 0) {
    needs.push({ goodsId: "garment", category: "textile", quantity: 1, priority: 1, reason: "new clothes for the season" });
  }
  if (input.festivalGoods && input.festivalGoods.length > 0) {
    // A separate stream keeps the everyday basket deterministic whether or not a
    // festival is running; only one seasonal errand is added per household-day.
    const festivalRandom = seededRandom(`${input.seed}:festival:${input.householdId}:${input.dayIndex}`);
    if (festivalRandom() < 0.75) {
      const index = Math.floor(festivalRandom() * input.festivalGoods.length);
      const good = input.festivalGoods[Math.min(index, input.festivalGoods.length - 1)]!;
      if (!needs.some((need) => need.goodsId === good.goodsId)) {
        needs.push({ goodsId: good.goodsId, category: good.category, quantity: 1, priority: 2, reason: "festival purchase" });
      }
    }
  }
  return needs;
}
