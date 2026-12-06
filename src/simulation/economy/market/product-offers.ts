import type { GoodsCatalog } from "../catalog/goods-catalog";
import type { EconomyBusiness } from "../business/business-types";
import type { PriceManager } from "./price-manager";
import type { MarketStockState, ProductOffer } from "./market-types";

/** Made-to-order products (a cooked meal, a pot of tea) are reported with this stock level. */
const MADE_TO_ORDER_QUANTITY = 99;

export interface OfferContext {
  stockOf: (goodsId: string) => number;
  /** Landed cost of the batch on the shelf, used as the pricing basis. */
  costOf: (goodsId: string) => number;
  canProduce: (goodsId: string) => boolean;
  stockStateOf: (goodsId: string) => MarketStockState;
  trading: boolean;
}

export function offerId(businessId: string, goodsId: string): string {
  return "offer:" + businessId + ":" + goodsId;
}

export function buildOffer(
  business: EconomyBusiness,
  goodsId: string,
  catalog: GoodsCatalog,
  prices: PriceManager,
  context: OfferContext,
): ProductOffer | null {
  if (!catalog.has(goodsId)) return null;
  const stock = context.stockOf(goodsId);
  const made = context.canProduce(goodsId);
  if (stock <= 0 && !made) return null;
  const good = catalog.require(goodsId);
  const costBasis = stock > 0 ? context.costOf(goodsId) : good.wholesalePrice;
  const unitPrice = prices.priceFor({
    trade: business.trade,
    goodsId,
    costBasis,
    stockState: context.stockStateOf(goodsId),
  });
  return {
    id: offerId(business.id, goodsId),
    businessId: business.id,
    goodsId,
    unitPrice,
    availableQuantity: stock > 0 ? stock : made ? MADE_TO_ORDER_QUANTITY : 0,
    minimumPurchaseQuantity: 1,
    active: context.trading,
  };
}

export function buildOffers(
  business: EconomyBusiness,
  catalog: GoodsCatalog,
  prices: PriceManager,
  context: OfferContext,
): ProductOffer[] {
  const offers: ProductOffer[] = [];
  for (const goodsId of business.productIds) {
    const offer = buildOffer(business, goodsId, catalog, prices, context);
    if (offer) offers.push(offer);
  }
  return offers;
}

export function offersForGoods(offers: ProductOffer[], goodsId: string): ProductOffer[] {
  return offers.filter((offer) => offer.goodsId === goodsId);
}

export function cheapestOffer(offers: ProductOffer[]): ProductOffer | null {
  let best: ProductOffer | null = null;
  for (const offer of offers) {
    if (!offer.active || offer.availableQuantity <= 0) continue;
    if (!best || offer.unitPrice < best.unitPrice) best = offer;
  }
  return best;
}
