import type { ProductionRecipe } from "../../simulation/economy/production/production-types";

/**
 * Conversion recipes. Yields and durations are simulation parameters, not historical
 * production records; they are tuned so a workshop or kitchen stays visibly busy for a shift.
 */
export const RECIPES: ProductionRecipe[] = [
  {
    id: "recipe-restaurant-meal",
    outputGoodsId: "meal",
    outputQuantity: 6,
    inputGoods: [
      { goodsId: "rice", quantity: 3 },
      { goodsId: "pork", quantity: 2 },
      { goodsId: "vegetables", quantity: 2 },
      { goodsId: "cooking-oil", quantity: 1 },
    ],
    productionMinutes: 40,
    requiredWorkerRole: "cook",
  },
  {
    id: "recipe-teahouse-brew",
    outputGoodsId: "tea-service",
    outputQuantity: 12,
    inputGoods: [
      { goodsId: "tea-leaf", quantity: 1 },
      { goodsId: "water", quantity: 1 },
    ],
    productionMinutes: 20,
    requiredWorkerRole: "tea-master",
  },
  {
    id: "recipe-inn-kitchen",
    outputGoodsId: "meal",
    outputQuantity: 3,
    inputGoods: [
      { goodsId: "rice", quantity: 2 },
      { goodsId: "vegetables", quantity: 1 },
      { goodsId: "pork", quantity: 1 },
    ],
    productionMinutes: 50,
    requiredWorkerRole: "cook",
  },
  {
    id: "recipe-tailor-garment",
    outputGoodsId: "garment",
    outputQuantity: 4,
    inputGoods: [
      { goodsId: "cloth", quantity: 2 },
      { goodsId: "trim", quantity: 1 },
    ],
    productionMinutes: 60,
    requiredWorkerRole: "tailor",
  },
  {
    id: "recipe-pharmacy-medicine",
    outputGoodsId: "medicine",
    outputQuantity: 10,
    inputGoods: [{ goodsId: "herbs", quantity: 3 }],
    productionMinutes: 45,
    requiredWorkerRole: "physician",
  },
  {
    id: "recipe-carpenter-wooden-ware",
    outputGoodsId: "wooden-ware",
    outputQuantity: 6,
    inputGoods: [{ goodsId: "timber", quantity: 4 }],
    productionMinutes: 60,
    requiredWorkerRole: "carpenter",
  },
  {
    id: "recipe-cartworkshop-cart-part",
    outputGoodsId: "cart-part",
    outputQuantity: 2,
    inputGoods: [
      { goodsId: "timber", quantity: 3 },
      { goodsId: "iron", quantity: 2 },
    ],
    productionMinutes: 90,
    requiredWorkerRole: "wheelwright",
  },
  {
    id: "recipe-restaurant-zongzi",
    outputGoodsId: "zongzi",
    outputQuantity: 6,
    inputGoods: [
      { goodsId: "rice", quantity: 2 },
      { goodsId: "beans", quantity: 1 },
      { goodsId: "salt", quantity: 1 },
    ],
    productionMinutes: 45,
    requiredWorkerRole: "cook",
  },
  {
    id: "recipe-restaurant-mooncake",
    outputGoodsId: "mooncake",
    outputQuantity: 6,
    inputGoods: [
      { goodsId: "wheat-flour", quantity: 2 },
      { goodsId: "cooking-oil", quantity: 1 },
      { goodsId: "fruit", quantity: 1 },
    ],
    productionMinutes: 40,
    requiredWorkerRole: "cook",
  },
  {
    id: "recipe-carpenter-festival-lantern",
    outputGoodsId: "festival-lantern",
    outputQuantity: 4,
    inputGoods: [
      { goodsId: "bamboo-ware", quantity: 2 },
      { goodsId: "dye", quantity: 1 },
    ],
    productionMinutes: 50,
    requiredWorkerRole: "carpenter",
  },
];
