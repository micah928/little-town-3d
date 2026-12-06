import type { GoodsCategory, GoodsUnit } from "../catalog/goods-types";

export type MarketStockState = "abundant" | "normal" | "low" | "out_of_stock";

export interface ProductOffer {
  id: string;
  businessId: string;
  goodsId: string;
  /** Integer 文 charged to the buyer. */
  unitPrice: number;
  availableQuantity: number;
  minimumPurchaseQuantity: number;
  active: boolean;
}

/** One row of the market panel: what the town charges today for a good. */
export interface MarketPriceRow {
  goodsId: string;
  name: string;
  category: GoodsCategory;
  unit: GoodsUnit;
  lowestPrice: number;
  highestPrice: number;
  totalStock: number;
  state: MarketStockState;
  demandScore: number;
}
