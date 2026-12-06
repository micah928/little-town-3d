import type { LedgerCategory, LedgerEntry, LedgerFilter, LedgerTotals } from "./ledger-types";

const EMPTY_CATEGORY = (): Record<LedgerCategory, { credit: number; debit: number }> => ({
  sales: { credit: 0, debit: 0 },
  purchase: { credit: 0, debit: 0 },
  procurement: { credit: 0, debit: 0 },
  wages: { credit: 0, debit: 0 },
  production: { credit: 0, debit: 0 },
  storage: { credit: 0, debit: 0 },
  service: { credit: 0, debit: 0 },
  capital: { credit: 0, debit: 0 },
});

/** Append-only book of every money movement. Entries are never edited or removed. */
export class LedgerManager {
  private readonly entries: LedgerEntry[] = [];
  private cursor = 0;

  append(input: Omit<LedgerEntry, "id">): LedgerEntry {
    const entry: LedgerEntry = { ...input, id: "led-" + String(++this.cursor).padStart(6, "0") };
    this.entries.push(entry);
    return { ...entry };
  }

  list(limit = 0): LedgerEntry[] {
    const slice = limit > 0 ? this.entries.slice(-limit) : this.entries;
    return slice.map((entry) => ({ ...entry }));
  }

  filter(query: LedgerFilter): LedgerEntry[] {
    return this.entries
      .filter((entry) => {
        if (query.accountId !== undefined && entry.accountId !== query.accountId) return false;
        if (query.transactionId !== undefined && entry.transactionId !== query.transactionId) return false;
        if (query.category !== undefined && entry.category !== query.category) return false;
        if (query.fromMinute !== undefined && entry.timestamp < query.fromMinute) return false;
        if (query.toMinute !== undefined && entry.timestamp > query.toMinute) return false;
        return true;
      })
      .map((entry) => ({ ...entry }));
  }

  netFor(accountId: string): number {
    let net = 0;
    for (const entry of this.entries) {
      if (entry.accountId !== accountId) continue;
      net += entry.direction === "credit" ? entry.amount : -entry.amount;
    }
    return net;
  }

  totals(query: LedgerFilter = {}): LedgerTotals {
    const totals: LedgerTotals = { credit: 0, debit: 0, byCategory: EMPTY_CATEGORY() };
    for (const entry of this.filter(query)) {
      totals[entry.direction] += entry.amount;
      totals.byCategory[entry.category][entry.direction] += entry.amount;
    }
    return totals;
  }

  count(): number {
    return this.entries.length;
  }

  sizeOfStream(): number {
    return this.entries.length;
  }
}
