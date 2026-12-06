import type { BusinessType } from "../../occupations/business-types";
import type { DailyTimeInterval } from "../../occupations/occupation-types";

/** Trade classification finer than stage-3 BusinessType, derived from the shop signage. */
export type TradeKind =
  | "restaurant"
  | "teahouse"
  | "inn"
  | "cloth-shop"
  | "pharmacy"
  | "grocery"
  | "food-shop"
  | "incense-shop"
  | "wine-shop"
  | "carpenter"
  | "cart-workshop"
  | "warehouse";

export const TRADE_KINDS: TradeKind[] = [
  "restaurant",
  "teahouse",
  "inn",
  "cloth-shop",
  "pharmacy",
  "grocery",
  "food-shop",
  "incense-shop",
  "wine-shop",
  "carpenter",
  "cart-workshop",
  "warehouse",
];

export type BusinessOperatingState = "closed" | "preparing" | "open" | "paused" | "closing" | "out_of_stock";

export interface RestockRule {
  goodsId: string;
  /** Stock level the shop tries to keep. */
  targetStock: number;
  /** Below this level a purchase order is raised. */
  safetyStock: number;
}

/**
 * Economy-side view of a stage-3 Business: same id and building, plus stock, money,
 * offers and trade rules. Stage-3 Business stays untouched so existing snapshots keep working.
 */
export interface EconomyBusiness {
  id: string;
  buildingId: string;
  name: string;
  type: BusinessType;
  trade: TradeKind;
  ownerResidentIds: string[];
  staffResidentIds: string[];
  openingHours: DailyTimeInterval[];
  capacity: number;
  inventoryId: string;
  accountId: string;
  productIds: string[];
  recipeIds: string[];
  restockRules: RestockRule[];
  operatingState: BusinessOperatingState;
  /** Warehouses and dock offices sell wholesale to shops instead of serving residents. */
  wholesale: boolean;
  /** Stage-5 loading zone that serves this building, when one exists. */
  loadingZoneId?: string;
  /** Where customers and staff walk to; the building id used by the walk network. */
  locationId: string;
}

export function isTradeKind(value: string): value is TradeKind {
  return (TRADE_KINDS as string[]).includes(value);
}
