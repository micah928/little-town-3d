import { describe, expect, it } from "vitest";
import { GOODS } from "../../../src/data/economy/goods";
import { GoodsCatalog } from "../../../src/simulation/economy/catalog/goods-catalog";
import { PriceManager } from "../../../src/simulation/economy/market/price-manager";
import { buildOffer, buildOffers, cheapestOffer, offerId, offersForGoods } from "../../../src/simulation/economy/market/product-offers";
import type { OfferContext } from "../../../src/simulation/economy/market/product-offers";
import type { EconomyBusiness } from "../../../src/simulation/economy/business/business-types";

const catalog = new GoodsCatalog(GOODS);
const prices = new PriceManager(catalog);

function shop(overrides: Partial<EconomyBusiness> = {}): EconomyBusiness {
  return {
    id: "biz-bldg-0003",
    buildingId: "bldg-0003",
    name: "李家布庄",
    type: "storefront",
    trade: "cloth-shop",
    ownerResidentIds: [],
    staffResidentIds: [],
    openingHours: [{ openMinute: 450, closeMinute: 1140 }],
    capacity: 2,
    inventoryId: "inv:biz-bldg-0003",
    accountId: "acc:business:biz-bldg-0003",
    productIds: ["cloth", "garment"],
    recipeIds: [],
    restockRules: [],
    operatingState: "open",
    wholesale: false,
    locationId: "bldg-0003",
    ...overrides,
  };
}

function context(overrides: Partial<OfferContext> = {}): OfferContext {
  return {
    stockOf: () => 20,
    costOf: () => 100,
    canProduce: () => false,
    stockStateOf: () => "normal",
    trading: true,
    ...overrides,
  };
}

describe("product offers", () => {
  it("builds a stable offer id per shop and good", () => {
    expect(offerId("biz-1", "cloth")).toBe("offer:biz-1:cloth");
  });

  it("prices the shelf from its landed cost", () => {
    const offer = buildOffer(shop(), "cloth", catalog, prices, context());
    expect(offer).not.toBeNull();
    expect(offer?.unitPrice).toBe(134);
    expect(offer?.availableQuantity).toBe(20);
    expect(offer?.active).toBe(true);
  });

  it("falls back to the wholesale price when the shelf is empty but can be made", () => {
    const offer = buildOffer(shop(), "garment", catalog, prices, context({ stockOf: () => 0, canProduce: () => true }));
    expect(offer?.availableQuantity).toBe(99);
    const wholesale = catalog.require("garment").wholesalePrice;
    expect(offer?.unitPrice).toBe(Math.round(wholesale * 1.34));
  });

  it("skips goods that are neither stocked nor makeable", () => {
    const offer = buildOffer(shop(), "cloth", catalog, prices, context({ stockOf: () => 0, canProduce: () => false }));
    expect(offer).toBeNull();
  });

  it("marks offers inactive while the shop is not trading", () => {
    const offers = buildOffers(shop(), catalog, prices, context({ trading: false }));
    expect(offers.length).toBe(2);
    expect(offers.every((offer) => !offer.active)).toBe(true);
  });

  it("filters by goods and picks the cheapest active offer", () => {
    const a = buildOffer(shop({ id: "biz-a" }), "cloth", catalog, prices, context({ costOf: () => 100 }))!;
    const b = buildOffer(shop({ id: "biz-b" }), "cloth", catalog, prices, context({ costOf: () => 80 }))!;
    const closed = buildOffer(shop({ id: "biz-c" }), "cloth", catalog, prices, context({ costOf: () => 50, trading: false }))!;
    const list = [a, b, closed];
    expect(offersForGoods(list, "cloth").length).toBe(3);
    expect(cheapestOffer(list)?.businessId).toBe("biz-b");
    expect(cheapestOffer([closed])).toBeNull();
  });
});
