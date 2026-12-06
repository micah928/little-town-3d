import type { BusinessOperatingState, EconomyBusiness } from "./business-types";
import { staffOnDuty } from "./business-staff";
import type { StaffPresence } from "./business-staff";
import { timeStateFor } from "./business-hours";

export interface OperatingContext {
  minuteOfDay: number;
  presence: StaffPresence;
  /** Available quantity of a good in the shop's own inventory. */
  stockOf: (goodsId: string) => number;
  /** True when a recipe of this shop can turn stocked inputs into the product. */
  canProduce: (goodsId: string) => boolean;
  paused?: boolean;
}

/**
 * Operating state combines clock, staffing and stock. A shop with nobody inside is
 * never "open" even inside its posted hours.
 */
export function resolveOperatingState(business: EconomyBusiness, context: OperatingContext): BusinessOperatingState {
  const time = timeStateFor(business.openingHours, context.minuteOfDay);
  if (time === "closed") return "closed";
  if (context.paused) return "paused";
  if (time === "closing") return "closing";
  if (!staffOnDuty(business, context.presence)) return "preparing";
  const sellable = business.productIds.filter((goodsId) => context.stockOf(goodsId) > 0 || context.canProduce(goodsId));
  if (sellable.length === 0) return "out_of_stock";
  return "open";
}

export function updateOperatingStates(businesses: EconomyBusiness[], contextFor: (business: EconomyBusiness) => OperatingContext): void {
  for (const business of businesses) {
    business.operatingState = resolveOperatingState(business, contextFor(business));
  }
}

export function isTrading(business: EconomyBusiness): boolean {
  return business.operatingState === "open";
}
