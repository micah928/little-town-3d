import type { GoodsCategory } from "../catalog/goods-types";

/** Resident shopping intent: created by the demand layer, walked by the pedestrian system. */
export type ShoppingIntentStatus = "created" | "travelling" | "shopping" | "completed" | "cancelled";

export interface ShoppingNeed {
  goodsId: string;
  category: GoodsCategory;
  quantity: number;
  priority: number;
  reason: string;
}

export interface ShoppingIntent {
  id: string;
  residentId: string;
  householdId: string;
  goodsId: string;
  quantity: number;
  budget: number;
  priority: number;
  createdAt: number;
  preferredBusinessIds: string[];
  status: ShoppingIntentStatus;
  businessId?: string;
  travellerId?: string;
  expectedArrivalMinute?: number;
  walkMetres?: number;
  transactionId?: string;
  spent?: number;
  units?: number;
  failureReason?: string;
}

export interface StoreCandidate {
  businessId: string;
  distance: number;
  unitPrice: number;
  available: number;
  madeToOrder: boolean;
  preferred: boolean;
}

/** Weights are simulation parameters, not historical figures. */
export interface DemandWeights {
  price: number;
  walk: number;
  availability: number;
  preference: number;
}

export const DEFAULT_DEMAND_WEIGHTS: DemandWeights = {
  price: 0.35,
  walk: 0.3,
  availability: 0.2,
  preference: 0.15,
};

export interface DemandSummary {
  created: number;
  completed: number;
  cancelled: number;
  unitsSold: number;
  revenue: number;
  averageWalkMetres: number;
  averageBasket: number;
}
