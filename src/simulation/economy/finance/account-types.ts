export type AccountOwnerType = "resident" | "household" | "business" | "warehouse" | "operator";

export const CURRENCY = "simulation-wen" as const;

/** All amounts are integers in 文. */
export interface Money {
  amount: number;
  currency: typeof CURRENCY;
}

export interface Account {
  id: string;
  ownerId: string;
  ownerType: AccountOwnerType;
  currency: typeof CURRENCY;
  balance: number;
}

export type AccountFailure = "unknown-account" | "insufficient-funds" | "invalid-amount" | "same-account";

export interface AccountOk<T> {
  ok: true;
  value: T;
}

export interface AccountError {
  ok: false;
  reason: AccountFailure;
  detail?: string;
}

export type AccountResult<T> = AccountOk<T> | AccountError;

export function money(amount: number): Money {
  return { amount: Math.round(amount), currency: CURRENCY };
}

export function accountIdFor(ownerType: AccountOwnerType, ownerId: string): string {
  return "acc:" + ownerType + ":" + ownerId;
}
