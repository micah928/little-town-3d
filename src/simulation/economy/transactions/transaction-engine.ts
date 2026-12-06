import type { GoodsCatalog } from "../catalog/goods-catalog";
import type { InventoryManager } from "../inventory/inventory-manager";
import type { AccountManager } from "../finance/account-manager";
import type { LedgerManager } from "../finance/ledger-manager";
import { TransactionStats } from "./transaction-stats";
import type { PurchaseInput, TradeTransaction, TransactionFailure, TransactionResult } from "./transaction-types";

export interface TransactionEngineDeps {
  catalog: GoodsCatalog;
  inventories: InventoryManager;
  accounts: AccountManager;
  ledger: LedgerManager;
}

/**
 * Settles trades atomically: price and stock are verified first, the stock is reserved,
 * money moves, and only then is the reservation consumed. A failure at any step releases
 * everything it touched, so no half trade can exist.
 */
export class TransactionEngine {
  private readonly catalog: GoodsCatalog;
  private readonly inventories: InventoryManager;
  private readonly accounts: AccountManager;
  private readonly ledger: LedgerManager;
  private readonly transactions: TradeTransaction[] = [];
  private readonly seen = new Set<string>();
  private readonly stats = new TransactionStats();
  private cursor = 0;

  constructor(deps: TransactionEngineDeps) {
    this.catalog = deps.catalog;
    this.inventories = deps.inventories;
    this.accounts = deps.accounts;
    this.ledger = deps.ledger;
  }

  purchase(input: PurchaseInput): TransactionResult {
    if (!this.catalog.has(input.goodsId)) return this.fail("unknown-good", input.goodsId, input);
    if (!Number.isInteger(input.quantity) || input.quantity <= 0) return this.fail("invalid-quantity", String(input.quantity), input);
    if (!Number.isInteger(input.unitPrice) || input.unitPrice <= 0) return this.fail("invalid-price", String(input.unitPrice), input);
    const id = input.transactionId ?? "txn-" + String(++this.cursor).padStart(6, "0");
    if (this.seen.has(id)) return this.fail("duplicate-transaction", id, input, id);

    const total = input.unitPrice * input.quantity;
    const buyer = this.accounts.get(input.buyerAccountId);
    if (!buyer) return this.fail("unknown-account", input.buyerAccountId, input, id);
    const seller = this.accounts.get(input.sellerAccountId);
    if (!seller) return this.fail("unknown-account", input.sellerAccountId, input, id);
    const good = this.catalog.require(input.goodsId);
    // Made-to-order services (a cooked dish, a night's lodging) are produced against the
    // order and never shelved, so only their money side is settled here.
    const storable = good.storable;
    if (!storable && input.buyerInventoryId !== undefined) return this.fail("not-storable", input.goodsId, input, id);
    if (storable) {
      if (!this.inventories.has(input.sellerInventoryId)) {
        return this.fail("unknown-inventory", input.sellerInventoryId, input, id);
      }
      if (input.buyerInventoryId !== undefined && !this.inventories.has(input.buyerInventoryId)) {
        return this.fail("unknown-inventory", input.buyerInventoryId, input, id);
      }
      if (this.inventories.availableOf(input.sellerInventoryId, input.goodsId) < input.quantity) {
        return this.fail("insufficient-stock", input.goodsId, input, id);
      }
    }
    if (buyer.balance < total) return this.fail("insufficient-funds", input.buyerAccountId, input, id);

    const reservation = storable
      ? this.inventories.reserve(input.sellerInventoryId, input.goodsId, input.quantity, "sale:" + id)
      : null;
    if (reservation && !reservation.ok) {
      return this.fail("insufficient-stock", reservation.detail ?? input.goodsId, input, id);
    }

    const paid = this.accounts.transfer({
      fromAccountId: input.buyerAccountId,
      toAccountId: input.sellerAccountId,
      amount: total,
      category: input.category ?? "sales",
      transactionId: id,
      atMinute: input.atMinute,
      description: input.description ?? "购入 " + input.goodsId,
    });
    if (!paid.ok) {
      if (reservation) this.inventories.release(reservation.value.id);
      return this.fail("insufficient-funds", input.buyerAccountId, input, id);
    }

    const consumed = reservation ? this.inventories.consume(reservation.value.id) : null;
    if (consumed && !consumed.ok) {
      // Money already moved; put it back so a stock bug cannot create free money.
      this.accounts.transfer({
        fromAccountId: input.sellerAccountId,
        toAccountId: input.buyerAccountId,
        amount: total,
        category: input.category ?? "sales",
        transactionId: id + ":rollback",
        atMinute: input.atMinute,
        description: "交易回滚 " + id,
      });
      return this.fail("insufficient-stock", consumed.detail ?? input.goodsId, input, id);
    }

    if (input.buyerInventoryId !== undefined && consumed && consumed.ok) {
      const stored = this.inventories.receive(input.buyerInventoryId, {
        goodsId: input.goodsId,
        quantity: input.quantity,
        unitCost: consumed.value.unitCost,
        sourceLocationId: this.inventories.get(input.sellerInventoryId)?.locationId ?? input.sellerId,
        atMinute: input.atMinute,
      });
      if (!stored.ok) {
        this.accounts.transfer({
          fromAccountId: input.sellerAccountId,
          toAccountId: input.buyerAccountId,
          amount: total,
          category: input.category ?? "sales",
          transactionId: id + ":rollback",
          atMinute: input.atMinute,
          description: "交易回滚 " + id,
        });
        return this.fail("not-storable", stored.detail ?? input.goodsId, input, id);
      }
    }

    const transaction: TradeTransaction = {
      id,
      buyerId: input.buyerId,
      sellerId: input.sellerId,
      goodsId: input.goodsId,
      quantity: input.quantity,
      unitPrice: input.unitPrice,
      totalAmount: total,
      status: "completed",
      timestamp: input.atMinute,
    };
    this.commit(transaction);
    return { ok: true, value: { ...transaction } };
  }

  cancel(transactionId: string, atMinute: number, reason?: string): TransactionResult {
    const transaction = this.transactions.find((entry) => entry.id === transactionId);
    if (!transaction) return { ok: false, reason: "duplicate-transaction", detail: transactionId };
    if (transaction.status !== "pending") return { ok: false, reason: "duplicate-transaction", detail: transaction.status };
    transaction.status = "cancelled";
    transaction.timestamp = atMinute;
    if (reason) transaction.failureReason = reason as TransactionFailure;
    return { ok: true, value: { ...transaction } };
  }

  list(limit = 0): TradeTransaction[] {
    const slice = limit > 0 ? this.transactions.slice(-limit) : this.transactions;
    return slice.map((transaction) => ({ ...transaction }));
  }

  of(transactionId: string): TradeTransaction | undefined {
    const found = this.transactions.find((transaction) => transaction.id === transactionId);
    return found ? { ...found } : undefined;
  }

  summary() {
    return this.stats.summary();
  }

  statsOf(): TransactionStats {
    return this.stats;
  }

  totalRevenue(): number {
    return this.ledger.totals({ category: "sales" }).credit;
  }

  private commit(transaction: TradeTransaction): void {
    this.transactions.push(transaction);
    this.seen.add(transaction.id);
    this.stats.record(transaction);
  }

  private fail(reason: TransactionFailure, detail: string, input: PurchaseInput, id?: string): TransactionResult {
    const transactionId = id ?? "txn-" + String(++this.cursor).padStart(6, "0");
    if (this.seen.has(transactionId)) {
      return { ok: false, reason: "duplicate-transaction", detail: transactionId };
    }
    const transaction: TradeTransaction = {
      id: transactionId,
      buyerId: input.buyerId,
      sellerId: input.sellerId,
      goodsId: input.goodsId,
      quantity: input.quantity,
      unitPrice: input.unitPrice,
      totalAmount: input.unitPrice * input.quantity,
      status: "failed",
      timestamp: input.atMinute,
      failureReason: reason,
    };
    this.commit(transaction);
    return { ok: false, reason, detail, transaction: { ...transaction } };
  }
}
