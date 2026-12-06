import type { TradeTransaction, TransactionStatus } from "./transaction-types";

export interface TransactionSummary {
  attempts: number;
  completed: number;
  failed: number;
  cancelled: number;
  unitsSold: number;
  revenue: number;
  spend: number;
}

/** Running counters over settled trades; recomputed incrementally, never per frame. */
export class TransactionStats {
  private readonly counters: Record<TransactionStatus, number> = {
    pending: 0,
    completed: 0,
    failed: 0,
    cancelled: 0,
  };
  private readonly unitsByGoods = new Map<string, number>();
  private readonly unitsBySeller = new Map<string, number>();
  private readonly revenueBySeller = new Map<string, number>();
  private readonly spendByBuyer = new Map<string, number>();
  private unitsSold = 0;
  private revenue = 0;
  private spend = 0;

  record(transaction: TradeTransaction): void {
    this.counters[transaction.status] += 1;
    if (transaction.status !== "completed") return;
    this.unitsSold += transaction.quantity;
    this.revenue += transaction.totalAmount;
    this.spend += transaction.totalAmount;
    this.unitsByGoods.set(transaction.goodsId, (this.unitsByGoods.get(transaction.goodsId) ?? 0) + transaction.quantity);
    this.unitsBySeller.set(transaction.sellerId, (this.unitsBySeller.get(transaction.sellerId) ?? 0) + transaction.quantity);
    this.revenueBySeller.set(transaction.sellerId, (this.revenueBySeller.get(transaction.sellerId) ?? 0) + transaction.totalAmount);
    this.spendByBuyer.set(transaction.buyerId, (this.spendByBuyer.get(transaction.buyerId) ?? 0) + transaction.totalAmount);
  }

  summary(): TransactionSummary {
    return {
      attempts: this.counters.pending + this.counters.completed + this.counters.failed + this.counters.cancelled,
      completed: this.counters.completed,
      failed: this.counters.failed,
      cancelled: this.counters.cancelled,
      unitsSold: this.unitsSold,
      revenue: this.revenue,
      spend: this.spend,
    };
  }

  unitsOf(goodsId: string): number {
    return this.unitsByGoods.get(goodsId) ?? 0;
  }

  /** Units sold by one seller; revenueOf/unitsSoldBy are the paired shop-level aggregates. */
  unitsSoldBy(sellerId: string): number {
    return this.unitsBySeller.get(sellerId) ?? 0;
  }

  revenueOf(sellerId: string): number {
    return this.revenueBySeller.get(sellerId) ?? 0;
  }

  spendOf(buyerId: string): number {
    return this.spendByBuyer.get(buyerId) ?? 0;
  }

  topGoods(limit = 5): { goodsId: string; units: number }[] {
    return [...this.unitsByGoods.entries()]
      .map(([goodsId, units]) => ({ goodsId, units }))
      .sort((a, b) => b.units - a.units || a.goodsId.localeCompare(b.goodsId))
      .slice(0, limit);
  }
}
