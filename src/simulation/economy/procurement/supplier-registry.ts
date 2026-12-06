import type { GoodsCatalog } from "../catalog/goods-catalog";
import type { InventoryManager } from "../inventory/inventory-manager";
import type { PriceManager } from "../market/price-manager";
import type { EconomyBusiness } from "../business/business-types";

export interface SupplierQuote {
  supplier: EconomyBusiness;
  unitCost: number;
  available: number;
}

/** Wholesale sellers (warehouses and dock offices) that shops buy from. */
export class SupplierRegistry {
  private readonly suppliers: EconomyBusiness[];

  constructor(
    businesses: EconomyBusiness[],
    private readonly inventories: InventoryManager,
    private readonly prices: PriceManager,
    private readonly catalog: GoodsCatalog,
  ) {
    this.suppliers = businesses
      .filter((business) => business.wholesale || business.trade === "warehouse")
      .sort((left, right) => left.id.localeCompare(right.id));
  }

  all(): EconomyBusiness[] {
    return [...this.suppliers];
  }

  find(goodsId: string): EconomyBusiness | undefined {
    return this.suppliers.find((supplier) => supplier.productIds.includes(goodsId));
  }

  /**
   * Cheapest supplier that actually holds the goods right now. A thin warehouse
   * still quotes: the buyer shrinks the order to what is on hand instead of
   * waiting for a full shelf that may never come.
   */
  quote(goodsId: string, quantity: number, excludeBusinessId?: string): SupplierQuote | null {
    const goods = this.catalog.get(goodsId);
    if (!goods) return null;
    let best: SupplierQuote | null = null;
    for (const supplier of this.suppliers) {
      if (supplier.id === excludeBusinessId) continue;
      const available = this.inventories.availableOf(supplier.inventoryId, goodsId);
      if (available <= 0) continue;
      const unitCost = this.prices.priceFor({
        trade: supplier.trade,
        goodsId,
        costBasis: goods.wholesalePrice,
        stockState: this.prices.stockState(available, Math.max(quantity, 6)),
      });
      if (!best || unitCost < best.unitCost) best = { supplier, unitCost, available };
    }
    return best;
  }
}
