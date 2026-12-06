export type LedgerCategory =
  | "sales"
  | "purchase"
  | "procurement"
  | "wages"
  | "production"
  | "storage"
  | "service"
  | "capital";

/** Debit leaves the account, credit enters it. */
export type LedgerDirection = "debit" | "credit";

export interface LedgerEntry {
  id: string;
  transactionId: string;
  accountId: string;
  amount: number;
  direction: LedgerDirection;
  category: LedgerCategory;
  /** Simulation minute of the entry. */
  timestamp: number;
  description: string;
}

export interface LedgerFilter {
  accountId?: string;
  transactionId?: string;
  category?: LedgerCategory;
  fromMinute?: number;
  toMinute?: number;
}

export interface LedgerTotals {
  credit: number;
  debit: number;
  byCategory: Record<LedgerCategory, { credit: number; debit: number }>;
}
