export type ProductionOrderStatus = "queued" | "processing" | "completed" | "failed" | "cancelled";

export interface RecipeInput {
  goodsId: string;
  quantity: number;
}

/** A conversion run by a workshop, kitchen or brewery. Inputs are consumed when the run starts. */
export interface ProductionRecipe {
  id: string;
  businessId?: string;
  outputGoodsId: string;
  outputQuantity: number;
  inputGoods: RecipeInput[];
  productionMinutes: number;
  requiredWorkerRole?: string;
}

export interface ProductionOrder {
  id: string;
  businessId: string;
  recipeId: string;
  outputQuantity: number;
  status: ProductionOrderStatus;
  createdAtMinute: number;
  startedAt?: number;
  completedAt?: number;
  inputCost?: number;
  failureReason?: string;
}

export type ProductionFailure =
  | "unknown-recipe"
  | "unknown-business"
  | "missing-inputs"
  | "no-worker"
  | "closed"
  | "invalid-quantity";

export interface ProductionResult<T> {
  ok: boolean;
  value?: T;
  reason?: ProductionFailure;
  detail?: string;
}
