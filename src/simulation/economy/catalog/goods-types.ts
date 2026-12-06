export type GoodsCategory = "food" | "drink" | "textile" | "medicine" | "household" | "material" | "service";

export type GoodsUnit = "piece" | "jin" | "dou" | "pi" | "bag" | "basket" | "portion" | "barrel";

export const GOODS_UNITS: GoodsUnit[] = ["piece", "jin", "dou", "pi", "bag", "basket", "portion", "barrel"];

export const GOODS_UNIT_LABELS: Record<GoodsUnit, string> = {
  piece: "件",
  jin: "斤",
  dou: "斗",
  pi: "匹",
  bag: "袋",
  basket: "篓",
  portion: "份",
  barrel: "坛",
};

export const GOODS_CATEGORY_LABELS: Record<GoodsCategory, string> = {
  food: "粮食食品",
  drink: "饮品茶酒",
  textile: "纺织",
  medicine: "医药",
  household: "日用百货",
  material: "手工业原料",
  service: "饮食住宿服务",
};

export type StorageType = "dry" | "cool" | "fragile" | "liquid" | "bulk";

export const STORAGE_TYPE_LABELS: Record<StorageType, string> = {
  dry: "干燥",
  cool: "冷藏",
  fragile: "易碎",
  liquid: "液体",
  bulk: "散装",
};

/**
 * One tradable good. Prices are simulation parameters in 文, not historical evidence.
 * Services (a meal, a pot of tea, a night's lodging) carry no weight and never enter an inventory.
 */
export interface GoodDefinition {
  id: string;
  name: string;
  category: GoodsCategory;
  unit: GoodsUnit;
  /** Retail price used when a business starts trading, integer 文. */
  basePrice: number;
  /** Wholesale price a supplier charges a business, integer 文. */
  wholesalePrice: number;
  weightPerUnit: number;
  volumePerUnit: number;
  perishable: boolean;
  shelfLifeMinutes?: number;
  storageType: StorageType;
  /** Stage-5 cargo bucket used when this good travels by cart or boat. Absent for services. */
  freightType?: string;
  /** Services cannot be stored, reserved or transported. */
  storable: boolean;
}

export function isGoodsUnit(value: string): value is GoodsUnit {
  return (GOODS_UNITS as string[]).includes(value);
}

export function goodsUnitLabel(unit: GoodsUnit): string {
  return GOODS_UNIT_LABELS[unit] ?? unit;
}
