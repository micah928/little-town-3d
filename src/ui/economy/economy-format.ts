import { useEffect, useRef, useState } from "react";
import { formatMinuteOfDay } from "../../simulation/clock/clock-types";
import type { BusinessOperatingState } from "../../simulation/economy/business/business-types";
import { goodsUnitLabel } from "../../simulation/economy/catalog/goods-types";
import type { EconomyEvent } from "../../simulation/economy/economy-events";
import type { MarketStockState } from "../../simulation/economy/market/market-types";
import type { SupplyOrderStatus } from "../../simulation/economy/procurement/external-supply";
import type { PurchaseOrderStatus } from "../../simulation/economy/procurement/procurement-types";
import type { ProductionOrderStatus } from "../../simulation/economy/production/production-types";
import type { TransactionStatus } from "../../simulation/economy/transactions/transaction-types";
import type { TownSimulation } from "../../simulation/initialize-town-simulation";

/** Economy panels poll the engine twice a second, never per frame. */
export const ECONOMY_POLL_MS = 500;

/**
 * Runs `read` on an interval and re-renders only when the cheap signature of
 * the new value differs from the one already rendered.
 */
export function useEconomyPoll<T>(
  read: () => T,
  signature?: (value: T) => string,
  deps: readonly unknown[] = [],
): T {
  const [value, setValue] = useState<T>(read);
  const readRef = useRef(read);
  const signatureRef = useRef(signature);
  const lastKeyRef = useRef<string | null>(null);
  readRef.current = read;
  signatureRef.current = signature;
  const depsKey = deps.map((entry) => String(entry)).join("|");

  useEffect(() => {
    const tick = (): void => {
      const next = readRef.current();
      const key = signatureRef.current ? signatureRef.current(next) : JSON.stringify(next);
      if (key === lastKeyRef.current) return;
      lastKeyRef.current = key;
      setValue(next);
    };
    tick();
    const timer = window.setInterval(tick, ECONOMY_POLL_MS);
    return () => window.clearInterval(timer);
  }, [depsKey]);

  return value;
}

export function formatMoney(value: number): string {
  if (!Number.isFinite(value)) return "—";
  return Math.round(value).toLocaleString("zh-CN") + " 文";
}

export function formatNumber(value: number): string {
  return Number.isFinite(value) ? Math.round(value).toLocaleString("zh-CN") : "—";
}

export function formatWeight(value: number): string {
  if (!Number.isFinite(value)) return "—";
  return (Math.round(value * 10) / 10).toLocaleString("zh-CN") + " 公斤";
}

/** Minutes (either a day offset or a clock offset) as HH:MM. */
export function formatClock(totalMinutes: number): string {
  return formatMinuteOfDay(totalMinutes);
}

export function shortId(id: string): string {
  return id.length <= 12 ? id : "…" + id.slice(-8);
}

export function percent(part: number, total: number): number {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) return 0;
  return Math.min(100, Math.max(0, (part / total) * 100));
}

export function percentLabel(value: number): string {
  return Number.isFinite(value) ? Math.round(value) + "%" : "—";
}

export function goodsName(sim: TownSimulation, goodsId: string): string {
  return sim.economy.catalog.get(goodsId)?.name ?? goodsId;
}

export function goodsUnit(sim: TownSimulation, goodsId: string): string {
  const goods = sim.economy.catalog.get(goodsId);
  return goods ? goodsUnitLabel(goods.unit) : "";
}

export function businessName(sim: TownSimulation, businessId: string): string {
  return sim.economy.businessById(businessId)?.name ?? businessId;
}

export const OPERATING_STATE_LABELS: Record<BusinessOperatingState, string> = {
  closed: "打烊",
  preparing: "备货",
  open: "营业中",
  paused: "歇业",
  closing: "收摊",
  out_of_stock: "缺货",
};

export const MARKET_STATE_LABELS: Record<MarketStockState, string> = {
  abundant: "充足",
  normal: "正常",
  low: "偏低",
  out_of_stock: "无货",
};

export const TRANSACTION_STATUS_LABELS: Record<TransactionStatus, string> = {
  pending: "待结",
  completed: "已成",
  cancelled: "作废",
  failed: "未成",
};

export const PURCHASE_STATUS_LABELS: Record<PurchaseOrderStatus, string> = {
  draft: "待批",
  approved: "已批",
  dispatched: "已发",
  in_transit: "在途",
  received: "已到",
  cancelled: "作废",
};

export const SUPPLY_STATUS_LABELS: Record<SupplyOrderStatus, string> = {
  ordered: "已订",
  in_transit: "在途",
  received: "已到",
  cancelled: "作废",
};

export const PRODUCTION_STATUS_LABELS: Record<ProductionOrderStatus, string> = {
  queued: "候工",
  processing: "制作中",
  completed: "已完成",
  failed: "未成",
  cancelled: "作废",
};

export const EVENT_TYPE_LABELS: Record<EconomyEvent["type"], string> = {
  "business-state": "经营",
  sale: "成交",
  "purchase-order": "进货",
  delivery: "到货",
  production: "产出",
  "stock-out": "缺货",
};

const PAYLOAD_LABELS: Record<string, string> = {
  state: "状态",
  quantity: "数量",
  goodsId: "货品",
  name: "名称",
  revenue: "货款",
  trades: "笔数",
  orders: "单数",
  recipeId: "方子",
  output: "产出",
  reason: "缘故",
  source: "来源",
};

/** Turns known enum payload values into the same Chinese words the panels use. */
function describeValue(key: string, value: string | number | boolean, type?: EconomyEvent["type"]): string {
  if (typeof value !== "string") return String(value);
  if (key === "state") {
    if (type === "business-state") {
      return OPERATING_STATE_LABELS[value as BusinessOperatingState] ?? value;
    }
    if (type) return MARKET_STATE_LABELS[value as MarketStockState] ?? value;
    return (
      OPERATING_STATE_LABELS[value as BusinessOperatingState] ??
      MARKET_STATE_LABELS[value as MarketStockState] ??
      value
    );
  }
  return value;
}

/** First two payload entries, with Chinese keys where known. */
export function describePayload(
  payload: Record<string, string | number | boolean>,
  type?: EconomyEvent["type"],
): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(payload)) {
    if (parts.length >= 2) break;
    parts.push((PAYLOAD_LABELS[key] ?? key) + " " + describeValue(key, value, type));
  }
  return parts.join(" · ");
}
