import { describe, expect, it } from "vitest";
import { LedgerManager } from "../../../src/simulation/economy/finance/ledger-manager";
import { AccountManager } from "../../../src/simulation/economy/finance/account-manager";
import { accountIdFor } from "../../../src/simulation/economy/finance/account-types";

function setup() {
  const ledger = new LedgerManager();
  const accounts = new AccountManager(ledger);
  const shop = accounts.open({ ownerId: "shop", ownerType: "business", balance: 500 });
  const customer = accounts.open({ ownerId: "res-0001", ownerType: "resident", balance: 120 });
  return { ledger, accounts, shop, customer };
}

describe("account manager", () => {
  it("derives stable account ids and opens idempotently", () => {
    const { accounts } = setup();
    expect(accountIdFor("resident", "res-0001")).toBe("acc:resident:res-0001");
    const again = accounts.open({ ownerId: "res-0001", ownerType: "resident" });
    expect(again.balance).toBe(120);
    expect(accounts.ids().length).toBe(2);
  });

  it("moves money and writes both ledger sides", () => {
    const { ledger, accounts, shop, customer } = setup();
    const result = accounts.transfer({
      fromAccountId: customer.id,
      toAccountId: shop.id,
      amount: 50,
      category: "purchase",
      transactionId: "tx-1",
      atMinute: 600,
      description: "买布",
    });
    expect(result.ok).toBe(true);
    expect(accounts.balanceOf(customer.id)).toBe(70);
    expect(accounts.balanceOf(shop.id)).toBe(550);
    expect(ledger.count()).toBe(2);
    expect(ledger.netFor(customer.id)).toBe(-50);
    expect(ledger.netFor(shop.id)).toBe(50);
  });

  it("refuses to overdraw and leaves the ledger untouched", () => {
    const { ledger, accounts, shop, customer } = setup();
    const result = accounts.transfer({
      fromAccountId: customer.id,
      toAccountId: shop.id,
      amount: 500,
      category: "purchase",
      transactionId: "tx-2",
      atMinute: 600,
      description: "买不起",
    });
    expect(result).toEqual({ ok: false, reason: "insufficient-funds", detail: customer.id });
    expect(accounts.balanceOf(customer.id)).toBe(120);
    expect(accounts.balanceOf(shop.id)).toBe(500);
    expect(ledger.count()).toBe(0);
  });

  it("rejects invalid amounts, same-account moves and unknown accounts", () => {
    const { accounts, shop } = setup();
    const base = { category: "purchase" as const, transactionId: "tx-3", atMinute: 1, description: "x" };
    expect(accounts.transfer({ ...base, fromAccountId: shop.id, toAccountId: shop.id, amount: 10 }).ok).toBe(false);
    expect(accounts.transfer({ ...base, fromAccountId: shop.id, toAccountId: "acc:business:missing", amount: 10 })).toEqual({
      ok: false,
      reason: "unknown-account",
      detail: "acc:business:missing",
    });
    const fractional = accounts.transfer({ ...base, fromAccountId: shop.id, toAccountId: "acc:business:missing", amount: 1.5 });
    expect(fractional).toEqual({ ok: false, reason: "invalid-amount", detail: "1.5" });
  });

  it("keeps the total amount of money constant", () => {
    const { accounts, shop, customer } = setup();
    const before = accounts.totalMoney();
    accounts.transfer({ fromAccountId: shop.id, toAccountId: customer.id, amount: 90, category: "wages", transactionId: "tx-4", atMinute: 700, description: "工钱" });
    accounts.transfer({ fromAccountId: customer.id, toAccountId: shop.id, amount: 30, category: "purchase", transactionId: "tx-5", atMinute: 710, description: "买茶" });
    expect(accounts.totalMoney()).toBe(before);
    expect(accounts.balanceOf(customer.id)).toBe(180);
  });

  it("finds accounts by owner and returns copies", () => {
    const { accounts } = setup();
    const found = accounts.ofOwner("business", "shop");
    expect(found?.balance).toBe(500);
    found!.balance = 9999;
    expect(accounts.balanceOf(accountIdFor("business", "shop"))).toBe(500);
    accounts.open({ ownerId: "shop", ownerType: "business" });
    expect(accounts.balanceOf(accountIdFor("business", "shop"))).toBe(500);
  });
});
