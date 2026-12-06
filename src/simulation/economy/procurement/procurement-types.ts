export type PurchaseOrderStatus =
  | "draft"
  | "approved"
  | "dispatched"
  | "in_transit"
  | "received"
  | "cancelled";

export type ProcurementFailure =
  | "unknown-business"
  | "unknown-supplier"
  | "unknown-goods"
  | "invalid-quantity"
  | "insufficient-funds"
  | "insufficient-supplier-stock"
  | "no-transport"
  | "no-supplier"
  | "not-required";

export interface PurchaseOrder {
  id: string;
  buyerBusinessId: string;
  supplierId: string;
  goodsId: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
  status: PurchaseOrderStatus;
  createdAt: number;
  approvedAt?: number;
  dispatchedAt?: number;
  receivedAt?: number;
  transportTaskId?: string;
  cargoId?: string;
  failureReason?: string;
}

/** One "the shelf is low, buy more" suggestion before an order exists. */
export interface RestockProposal {
  businessId: string;
  goodsId: string;
  quantity: number;
  available: number;
  safetyStock: number;
  targetStock: number;
  supplierId: string;
  unitCost: number;
  totalCost: number;
}

export interface ProcurementSummary {
  created: number;
  dispatched: number;
  received: number;
  cancelled: number;
  unitsReceived: number;
  spend: number;
  open: number;
}
