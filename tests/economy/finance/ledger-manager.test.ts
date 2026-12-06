import { describe, expect, it } from "vitest";
import { LedgerManager } from "../../../src/simulation/economy/finance/ledger-manager";

describe("ledger manager", () => {
  it("appends entries with a stable id sequence", () => {
    const ledger = new LedgerManager();
    const first = ledger.append({
      transactionId: "tx-1",
      accountId: "acc:business:a",
      amount: 120,
      direction: "debit",
      category: "purchase",
      timestamp: 400,
      description: "买米",
    });
    const second = ledger.append({
      transactionId: "tx-1",
      accountId: "acc:business:b",
      amount: 120,
      direction: "credit",
      category: "sales",
      timestamp: 400,
      description: "卖米",
    });
    expect(first.id).toBe("led-000001");
    expect(second.id).toBe("led-000002");
    expect(ledger.count()).toBe(2);
  });

  it("filters by account, transaction, category and minute range", () => {
    const ledger = new LedgerManager();
    ledger.append({ transactionId: "tx-1", accountId: "a", amount: 10, direction: "debit", category: "purchase", timestamp: 100, description: "x" });
    ledger.append({ transactionId: "tx-2", accountId: "b", amount: 20, direction: "credit", category: "sales", timestamp: 200, description: "y" });
    expect(ledger.filter({ accountId: "a" }).length).toBe(1);
    expect(ledger.filter({ transactionId: "tx-2" }).length).toBe(1);
    expect(ledger.filter({ category: "sales" }).length).toBe(1);
    expect(ledger.filter({ fromMinute: 150, toMinute: 250 }).length).toBe(1);
  });

  it("nets debits against credits per account", () => {
    const ledger = new LedgerManager();
    ledger.append({ transactionId: "tx-1", accountId: "a", amount: 100, direction: "credit", category: "capital", timestamp: 0, description: "本钱" });
    ledger.append({ transactionId: "tx-2", accountId: "a", amount: 30, direction: "debit", category: "purchase", timestamp: 10, description: "买布" });
    expect(ledger.netFor("a")).toBe(70);
    expect(ledger.netFor("missing")).toBe(0);
  });

  it("totals credit, debit and each category", () => {
    const ledger = new LedgerManager();
    ledger.append({ transactionId: "tx-1", accountId: "a", amount: 100, direction: "credit", category: "sales", timestamp: 0, description: "营业收入" });
    ledger.append({ transactionId: "tx-1", accountId: "b", amount: 100, direction: "debit", category: "purchase", timestamp: 0, description: "顾客付款" });
    const totals = ledger.totals();
    expect(totals.credit).toBe(100);
    expect(totals.debit).toBe(100);
    expect(totals.byCategory.sales.credit).toBe(100);
    expect(totals.byCategory.purchase.debit).toBe(100);
    expect(ledger.list(1).length).toBe(1);
  });

  it("returns copies so callers cannot rewrite history", () => {
    const ledger = new LedgerManager();
    ledger.append({ transactionId: "tx-1", accountId: "a", amount: 10, direction: "debit", category: "service", timestamp: 5, description: "茶钱" });
    const rows = ledger.list();
    rows[0]!.amount = 999;
    expect(ledger.list()[0]!.amount).toBe(10);
  });
});
