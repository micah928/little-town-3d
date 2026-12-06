import type { Account, AccountOwnerType, AccountResult } from "./account-types";
import { CURRENCY, accountIdFor } from "./account-types";
import type { LedgerManager } from "./ledger-manager";
import type { LedgerCategory, LedgerEntry } from "./ledger-types";

export interface TransferInput {
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  category: LedgerCategory;
  transactionId: string;
  atMinute: number;
  description: string;
}

export interface TransferOutcome {
  amount: number;
  fromBalance: number;
  toBalance: number;
  entries: LedgerEntry[];
}

/**
 * Holds every 文 in the town. Money only ever moves between accounts through transfer(),
 * so the sum of all balances is invariant.
 */
export class AccountManager {
  private readonly store = new Map<string, Account>();
  private readonly ledger: LedgerManager;

  constructor(ledger: LedgerManager) {
    this.ledger = ledger;
  }

  open(input: { ownerId: string; ownerType: AccountOwnerType; balance?: number }): Account {
    const id = accountIdFor(input.ownerType, input.ownerId);
    const existing = this.store.get(id);
    if (existing) return { ...existing };
    const balance = Math.max(0, Math.round(input.balance ?? 0));
    const account: Account = {
      id,
      ownerId: input.ownerId,
      ownerType: input.ownerType,
      currency: CURRENCY,
      balance,
    };
    this.store.set(id, account);
    return { ...account };
  }

  has(accountId: string): boolean {
    return this.store.has(accountId);
  }

  get(accountId: string): Account | undefined {
    const account = this.store.get(accountId);
    return account ? { ...account } : undefined;
  }

  ofOwner(ownerType: AccountOwnerType, ownerId: string): Account | undefined {
    return this.get(accountIdFor(ownerType, ownerId));
  }

  balanceOf(accountId: string): number {
    return this.store.get(accountId)?.balance ?? 0;
  }

  ids(): string[] {
    return [...this.store.keys()];
  }

  accounts(): Account[] {
    return [...this.store.values()].map((account) => ({ ...account }));
  }

  totalMoney(): number {
    let total = 0;
    for (const account of this.store.values()) total += account.balance;
    return total;
  }

  transfer(input: TransferInput): AccountResult<TransferOutcome> {
    if (!Number.isInteger(input.amount) || input.amount <= 0) {
      return { ok: false, reason: "invalid-amount", detail: String(input.amount) };
    }
    if (input.fromAccountId === input.toAccountId) {
      return { ok: false, reason: "same-account", detail: input.fromAccountId };
    }
    const from = this.store.get(input.fromAccountId);
    if (!from) return { ok: false, reason: "unknown-account", detail: input.fromAccountId };
    const to = this.store.get(input.toAccountId);
    if (!to) return { ok: false, reason: "unknown-account", detail: input.toAccountId };
    if (from.balance < input.amount) {
      return { ok: false, reason: "insufficient-funds", detail: input.fromAccountId };
    }
    from.balance -= input.amount;
    to.balance += input.amount;
    const entries = [
      this.ledger.append({
        transactionId: input.transactionId,
        accountId: from.id,
        amount: input.amount,
        direction: "debit",
        category: input.category,
        timestamp: input.atMinute,
        description: input.description,
      }),
      this.ledger.append({
        transactionId: input.transactionId,
        accountId: to.id,
        amount: input.amount,
        direction: "credit",
        category: input.category,
        timestamp: input.atMinute,
        description: input.description,
      }),
    ];
    return {
      ok: true,
      value: { amount: input.amount, fromBalance: from.balance, toBalance: to.balance, entries },
    };
  }
}
