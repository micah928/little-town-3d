import type { LedgerCategory } from "../finance/ledger-types";

export type TransactionStatus = "pending" | "completed" | "cancelled" | "failed";

export type TransactionFailure =
  | "unknown-good"
  | "invalid-quantity"
  | "invalid-price"
  | "duplicate-transaction"
  | "insufficient-funds"
  | "insufficient-stock"
  | "unknown-account"
  | "unknown-inventory"
  | "not-storable";

/** One trade between a buyer and a seller. Ids are unique for the lifetime of the town. */
export interface TradeTransaction {
  id: string;
  buyerId: string;
  sellerId: string;
  goodsId: string;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  status: TransactionStatus;
  /** Simulated minute the trade was settled. */
  timestamp: number;
  failureReason?: TransactionFailure;
}

export interface TransactionOk {
  ok: true;
  value: TradeTransaction;
}

export interface TransactionError {
  ok: false;
  reason: TransactionFailure;
  detail?: string;
  /** Present when the attempt was recorded as a failed transaction. */
  transaction?: TradeTransaction;
}

export type TransactionResult = TransactionOk | TransactionError;

export interface PurchaseInput {
  /** Caller-supplied id makes retries idempotent; omitted ids are generated. */
  transactionId?: string;
  buyerId: string;
  sellerId: string;
  buyerAccountId: string;
  sellerAccountId: string;
  sellerInventoryId: string;
  /** Absent when the buyer consumes the goods immediately, e.g. a meal. */
  buyerInventoryId?: string;
  goodsId: string;
  quantity: number;
  unitPrice: number;
  atMinute: number;
  description?: string;
  category?: LedgerCategory;
}
