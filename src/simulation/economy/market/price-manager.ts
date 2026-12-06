import type { GoodsCatalog } from "../catalog/goods-catalog";
import type { TradeKind } from "../business/business-types";
import type { MarketStockState } from "./market-types";

export interface PriceRules {
  /** Retail markup per trade over the landed cost. */
  markupByTrade: Partial<Record<TradeKind, number>>;
  defaultMarkup: number;
  /** Multiplier applied when stock is scarce. */
  scarcity: Record<MarketStockState, number>;
  /** Scarcity adjustment is clamped to this fraction, e.g. 0.15 = ±15%. */
  maxAdjust: number;
}

export const DEFAULT_PRICE_RULES: PriceRules = {
  markupByTrade: {
    restaurant: 1.62,
    teahouse: 1.8,
    inn: 1.9,
    "cloth-shop": 1.34,
    pharmacy: 1.52,
    grocery: 1.3,
    "food-shop": 1.26,
    "incense-shop": 1.46,
    "wine-shop": 1.55,
    carpenter: 1.42,
    "cart-workshop": 1.48,
    warehouse: 1.12,
  },
  defaultMarkup: 1.35,
  scarcity: { abundant: 1, normal: 1, low: 1.1, out_of_stock: 1.15 },
  maxAdjust: 0.15,
};

/**
 * Turns a landed cost into an integer retail price. Prices are computed on demand and
 * never stored per frame; the scarcity term is clamped so a shortage cannot runaway.
 */
export class PriceManager {
  private readonly catalog: GoodsCatalog;
  private readonly rules: PriceRules;

  constructor(catalog: GoodsCatalog, rules: Partial<PriceRules> = {}) {
    this.catalog = catalog;
    this.rules = {
      markupByTrade: { ...DEFAULT_PRICE_RULES.markupByTrade, ...(rules.markupByTrade ?? {}) },
      defaultMarkup: rules.defaultMarkup ?? DEFAULT_PRICE_RULES.defaultMarkup,
      scarcity: { ...DEFAULT_PRICE_RULES.scarcity, ...(rules.scarcity ?? {}) },
      maxAdjust: rules.maxAdjust ?? DEFAULT_PRICE_RULES.maxAdjust,
    };
  }

  markupFor(trade: TradeKind): number {
    return this.rules.markupByTrade[trade] ?? this.rules.defaultMarkup;
  }

  /** Clamped scarcity multiplier, exposed for tests of the pricing interface. */
  adjustFor(state: MarketStockState): number {
    const raw = this.rules.scarcity[state] ?? 1;
    const min = 1 - this.rules.maxAdjust;
    const max = 1 + this.rules.maxAdjust;
    return Math.min(max, Math.max(min, raw));
  }

  priceFor(input: { trade: TradeKind; goodsId: string; costBasis: number; stockState: MarketStockState }): number {
    const good = this.catalog.get(input.goodsId);
    const fallback = good?.basePrice ?? 1;
    const cost = input.costBasis > 0 ? input.costBasis : fallback;
    const raw = cost * this.markupFor(input.trade) * this.adjustFor(input.stockState);
    return Math.max(1, Math.round(raw));
  }

  wholesalePriceFor(goodsId: string): number {
    const good = this.catalog.get(goodsId);
    return good?.wholesalePrice ?? 1;
  }

  stockState(available: number, target: number): MarketStockState {
    if (available <= 0) return "out_of_stock";
    if (target <= 0) return "normal";
    const ratio = available / target;
    if (ratio >= 0.6) return "abundant";
    if (ratio >= 0.25) return "normal";
    return "low";
  }

  rulesSnapshot(): PriceRules {
    return {
      markupByTrade: { ...this.rules.markupByTrade },
      defaultMarkup: this.rules.defaultMarkup,
      scarcity: { ...this.rules.scarcity },
      maxAdjust: this.rules.maxAdjust,
    };
  }
}
