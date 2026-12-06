import type { TradeKind } from "../../simulation/economy/business/business-types";

export interface TradeRestockRule {
  goodsId: string;
  targetStock: number;
  safetyStock: number;
}

export interface TradePreset {
  kind: TradeKind;
  label: string;
  /** Retail markup over landed cost; a simulation parameter, not a historical price list. */
  markup: number;
  productIds: string[];
  recipeIds: string[];
  restock: TradeRestockRule[];
  capacityUnits: number;
  capacityKg: number;
  wholesale: boolean;
  /** Opening capital issued to the shop, in 文. */
  capital: number;
}

export const TRADE_PRESETS: TradePreset[] = [
  {
    kind: "restaurant",
    label: "酒楼",
    markup: 1.62,
    productIds: ["meal", "wine", "tea-service", "zongzi", "mooncake"],
    recipeIds: ["recipe-restaurant-meal", "recipe-restaurant-zongzi", "recipe-restaurant-mooncake"],
    restock: [
      { goodsId: "rice", targetStock: 60, safetyStock: 18 },
      { goodsId: "pork", targetStock: 30, safetyStock: 10 },
      { goodsId: "vegetables", targetStock: 40, safetyStock: 14 },
      { goodsId: "cooking-oil", targetStock: 18, safetyStock: 6 },
      { goodsId: "wine", targetStock: 24, safetyStock: 8 },
      { goodsId: "tea-leaf", targetStock: 10, safetyStock: 4 },
      { goodsId: "beans", targetStock: 10, safetyStock: 4 },
      { goodsId: "salt", targetStock: 10, safetyStock: 4 },
      { goodsId: "wheat-flour", targetStock: 12, safetyStock: 5 },
      { goodsId: "fruit", targetStock: 10, safetyStock: 4 },
      { goodsId: "zongzi", targetStock: 18, safetyStock: 6 },
      { goodsId: "mooncake", targetStock: 18, safetyStock: 6 },
    ],
    capacityUnits: 600,
    capacityKg: 1600,
    wholesale: false,
    capital: 2600,
  },
  {
    kind: "teahouse",
    label: "茶坊",
    markup: 1.8,
    productIds: ["tea-service", "tea-leaf", "water"],
    recipeIds: ["recipe-teahouse-brew"],
    restock: [
      { goodsId: "tea-leaf", targetStock: 24, safetyStock: 8 },
      { goodsId: "water", targetStock: 20, safetyStock: 8 },
      { goodsId: "incense", targetStock: 8, safetyStock: 3 },
    ],
    capacityUnits: 300,
    capacityKg: 700,
    wholesale: false,
    capital: 1800,
  },
  {
    kind: "inn",
    label: "客店",
    markup: 1.9,
    productIds: ["lodging", "meal", "wine", "zongzi", "mooncake"],
    recipeIds: ["recipe-inn-kitchen"],
    restock: [
      { goodsId: "rice", targetStock: 40, safetyStock: 12 },
      { goodsId: "vegetables", targetStock: 24, safetyStock: 8 },
      { goodsId: "pork", targetStock: 18, safetyStock: 6 },
      { goodsId: "wine", targetStock: 16, safetyStock: 6 },
      { goodsId: "zongzi", targetStock: 12, safetyStock: 4 },
      { goodsId: "mooncake", targetStock: 12, safetyStock: 4 },
    ],
    capacityUnits: 400,
    capacityKg: 1100,
    wholesale: false,
    capital: 2400,
  },
  {
    kind: "cloth-shop",
    label: "布庄",
    markup: 1.34,
    productIds: ["cloth", "silk", "hemp", "garment", "shoes", "trim"],
    recipeIds: ["recipe-tailor-garment"],
    restock: [
      { goodsId: "cloth", targetStock: 40, safetyStock: 12 },
      { goodsId: "silk", targetStock: 14, safetyStock: 4 },
      { goodsId: "hemp", targetStock: 24, safetyStock: 8 },
      { goodsId: "trim", targetStock: 16, safetyStock: 6 },
      { goodsId: "shoes", targetStock: 10, safetyStock: 4 },
    ],
    capacityUnits: 500,
    capacityKg: 1200,
    wholesale: false,
    capital: 3000,
  },
  {
    kind: "pharmacy",
    label: "药铺",
    markup: 1.52,
    productIds: ["medicine", "ointment", "herbs", "bandage"],
    recipeIds: ["recipe-pharmacy-medicine"],
    restock: [
      { goodsId: "herbs", targetStock: 32, safetyStock: 10 },
      { goodsId: "bandage", targetStock: 14, safetyStock: 5 },
      { goodsId: "ointment", targetStock: 8, safetyStock: 3 },
    ],
    capacityUnits: 320,
    capacityKg: 700,
    wholesale: false,
    capital: 2200,
  },
  {
    kind: "grocery",
    label: "杂货铺",
    markup: 1.3,
    productIds: ["salt", "cooking-oil", "incense", "pottery", "bamboo-ware", "tools", "lamp", "firewood", "fruit", "festival-lantern", "peach-wood-charm", "mugwort-bundle"],
    recipeIds: [],
    restock: [
      { goodsId: "salt", targetStock: 36, safetyStock: 12 },
      { goodsId: "cooking-oil", targetStock: 22, safetyStock: 8 },
      { goodsId: "incense", targetStock: 12, safetyStock: 4 },
      { goodsId: "bamboo-ware", targetStock: 14, safetyStock: 5 },
      { goodsId: "firewood", targetStock: 20, safetyStock: 8 },
      { goodsId: "lamp", targetStock: 6, safetyStock: 2 },
      { goodsId: "festival-lantern", targetStock: 12, safetyStock: 4 },
      { goodsId: "peach-wood-charm", targetStock: 16, safetyStock: 6 },
      { goodsId: "mugwort-bundle", targetStock: 14, safetyStock: 5 },
    ],
    capacityUnits: 480,
    capacityKg: 1400,
    wholesale: false,
    capital: 2000,
  },
  {
    kind: "food-shop",
    label: "食店",
    markup: 1.26,
    productIds: ["fish", "pork", "vegetables", "fruit", "rice", "zongzi", "mooncake"],
    recipeIds: [],
    restock: [
      { goodsId: "fish", targetStock: 30, safetyStock: 10 },
      { goodsId: "pork", targetStock: 24, safetyStock: 8 },
      { goodsId: "vegetables", targetStock: 36, safetyStock: 12 },
      { goodsId: "fruit", targetStock: 24, safetyStock: 8 },
      { goodsId: "zongzi", targetStock: 20, safetyStock: 7 },
      { goodsId: "mooncake", targetStock: 20, safetyStock: 7 },
    ],
    capacityUnits: 360,
    capacityKg: 900,
    wholesale: false,
    capital: 1600,
  },
  {
    kind: "incense-shop",
    label: "香铺",
    markup: 1.46,
    productIds: ["incense", "pottery", "lamp", "porcelain", "bamboo-ware", "festival-lantern", "peach-wood-charm"],
    recipeIds: [],
    restock: [
      { goodsId: "incense", targetStock: 30, safetyStock: 10 },
      { goodsId: "pottery", targetStock: 16, safetyStock: 6 },
      { goodsId: "lamp", targetStock: 10, safetyStock: 4 },
      { goodsId: "porcelain", targetStock: 12, safetyStock: 4 },
      { goodsId: "festival-lantern", targetStock: 10, safetyStock: 4 },
      { goodsId: "peach-wood-charm", targetStock: 10, safetyStock: 4 },
    ],
    capacityUnits: 320,
    capacityKg: 1000,
    wholesale: false,
    capital: 1800,
  },
  {
    kind: "wine-shop",
    label: "酒肆",
    markup: 1.55,
    productIds: ["wine", "tea-service", "meal"],
    recipeIds: ["recipe-restaurant-meal"],
    restock: [
      { goodsId: "wine", targetStock: 40, safetyStock: 12 },
      { goodsId: "rice", targetStock: 30, safetyStock: 10 },
      { goodsId: "pork", targetStock: 14, safetyStock: 5 },
    ],
    capacityUnits: 420,
    capacityKg: 1300,
    wholesale: false,
    capital: 2000,
  },
  {
    kind: "carpenter",
    label: "木作",
    markup: 1.42,
    productIds: ["wooden-ware", "tools", "bamboo-ware", "cart-part", "festival-lantern"],
    recipeIds: ["recipe-carpenter-wooden-ware", "recipe-carpenter-festival-lantern"],
    restock: [
      { goodsId: "timber", targetStock: 48, safetyStock: 16 },
      { goodsId: "iron", targetStock: 18, safetyStock: 6 },
      { goodsId: "bamboo-ware", targetStock: 18, safetyStock: 6 },
      { goodsId: "dye", targetStock: 12, safetyStock: 4 },
    ],
    capacityUnits: 700,
    capacityKg: 2200,
    wholesale: false,
    capital: 2200,
  },
  {
    kind: "cart-workshop",
    label: "车作",
    markup: 1.48,
    productIds: ["cart-part", "tools", "wooden-ware"],
    recipeIds: ["recipe-cartworkshop-cart-part"],
    restock: [
      { goodsId: "timber", targetStock: 40, safetyStock: 14 },
      { goodsId: "iron", targetStock: 24, safetyStock: 8 },
    ],
    capacityUnits: 650,
    capacityKg: 2400,
    wholesale: false,
    capital: 2400,
  },
  {
    kind: "warehouse",
    label: "货栈",
    markup: 1.12,
    productIds: [
      "rice", "wheat-flour", "millet", "beans", "cooking-oil", "pork", "fish", "vegetables", "fruit", "salt",
      "tea-leaf", "wine", "water", "cloth", "silk", "hemp", "garment", "shoes", "trim", "yarn",
      "herbs", "medicine", "ointment", "bandage", "pottery", "porcelain", "wooden-ware", "lamp",
      "bamboo-ware", "tools", "incense", "timber", "iron", "dye", "cart-part", "firewood",
      "zongzi", "mooncake", "festival-lantern", "peach-wood-charm", "mugwort-bundle",
    ],
    recipeIds: [],
    // A 货栈 keeps every line the street trades; the shops below restock from it.
    restock: [
      { goodsId: "rice", targetStock: 160, safetyStock: 50 },
      { goodsId: "wheat-flour", targetStock: 120, safetyStock: 36 },
      { goodsId: "millet", targetStock: 60, safetyStock: 20 },
      { goodsId: "beans", targetStock: 50, safetyStock: 16 },
      { goodsId: "cooking-oil", targetStock: 60, safetyStock: 20 },
      { goodsId: "pork", targetStock: 40, safetyStock: 14 },
      { goodsId: "fish", targetStock: 40, safetyStock: 14 },
      { goodsId: "vegetables", targetStock: 70, safetyStock: 24 },
      { goodsId: "fruit", targetStock: 40, safetyStock: 14 },
      { goodsId: "salt", targetStock: 110, safetyStock: 36 },
      { goodsId: "tea-leaf", targetStock: 60, safetyStock: 20 },
      { goodsId: "wine", targetStock: 40, safetyStock: 14 },
      { goodsId: "water", targetStock: 40, safetyStock: 14 },
      { goodsId: "cloth", targetStock: 80, safetyStock: 26 },
      { goodsId: "silk", targetStock: 30, safetyStock: 10 },
      { goodsId: "hemp", targetStock: 50, safetyStock: 16 },
      { goodsId: "garment", targetStock: 40, safetyStock: 14 },
      { goodsId: "shoes", targetStock: 30, safetyStock: 10 },
      { goodsId: "trim", targetStock: 20, safetyStock: 8 },
      { goodsId: "yarn", targetStock: 30, safetyStock: 10 },
      { goodsId: "herbs", targetStock: 50, safetyStock: 16 },
      { goodsId: "medicine", targetStock: 40, safetyStock: 14 },
      { goodsId: "ointment", targetStock: 20, safetyStock: 8 },
      { goodsId: "bandage", targetStock: 20, safetyStock: 8 },
      { goodsId: "pottery", targetStock: 60, safetyStock: 20 },
      { goodsId: "porcelain", targetStock: 40, safetyStock: 14 },
      { goodsId: "wooden-ware", targetStock: 40, safetyStock: 14 },
      { goodsId: "lamp", targetStock: 20, safetyStock: 8 },
      { goodsId: "bamboo-ware", targetStock: 40, safetyStock: 14 },
      { goodsId: "tools", targetStock: 30, safetyStock: 10 },
      { goodsId: "incense", targetStock: 30, safetyStock: 10 },
      { goodsId: "timber", targetStock: 120, safetyStock: 40 },
      { goodsId: "iron", targetStock: 50, safetyStock: 16 },
      { goodsId: "dye", targetStock: 30, safetyStock: 10 },
      { goodsId: "cart-part", targetStock: 10, safetyStock: 4 },
      { goodsId: "firewood", targetStock: 90, safetyStock: 30 },
      { goodsId: "zongzi", targetStock: 50, safetyStock: 18 },
      { goodsId: "mooncake", targetStock: 50, safetyStock: 18 },
      { goodsId: "festival-lantern", targetStock: 40, safetyStock: 14 },
      { goodsId: "peach-wood-charm", targetStock: 40, safetyStock: 14 },
      { goodsId: "mugwort-bundle", targetStock: 40, safetyStock: 14 },
    ],
    capacityUnits: 5200,
    capacityKg: 14000,
    wholesale: true,
    capital: 14000,
  },
];

export const TRADE_PRESET_BY_KIND = new Map(TRADE_PRESETS.map((preset) => [preset.kind, preset]));

export function tradePreset(kind: TradeKind): TradePreset {
  const preset = TRADE_PRESET_BY_KIND.get(kind);
  if (!preset) throw new Error("unknown trade: " + kind);
  return preset;
}

export const TRADE_LABELS: Record<TradeKind, string> = Object.fromEntries(
  TRADE_PRESETS.map((preset) => [preset.kind, preset.label]),
) as Record<TradeKind, string>;
