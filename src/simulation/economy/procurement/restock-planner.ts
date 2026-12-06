import type { InventoryManager } from "../inventory/inventory-manager";
import type { EconomyBusiness } from "../business/business-types";
import type { SupplierRegistry } from "./supplier-registry";
import type { RestockProposal } from "./procurement-types";

/**
 * Turns a shop's restock rules into concrete proposals. A shop only asks for
 * goods it actually sells, and only once the shelf has fallen below the safety
 * level; the quantity tops the shelf back up to its target.
 */
export function planRestock(business: EconomyBusiness, inventories: InventoryManager, suppliers: SupplierRegistry): RestockProposal[] {
  if (business.wholesale) return [];
  const proposals: RestockProposal[] = [];
  for (const rule of business.restockRules) {
    if (!business.productIds.includes(rule.goodsId)) continue;
    const available = inventories.availableOf(business.inventoryId, rule.goodsId);
    if (available > rule.safetyStock) continue;
    const wanted = Math.max(1, Math.ceil(rule.targetStock - available));
    const quote = suppliers.quote(rule.goodsId, wanted, business.id);
    if (!quote) continue;
    const quantity = Math.min(wanted, quote.available);
    if (quantity < 1) continue;
    proposals.push({
      businessId: business.id,
      goodsId: rule.goodsId,
      quantity,
      available,
      safetyStock: rule.safetyStock,
      targetStock: rule.targetStock,
      supplierId: quote.supplier.id,
      unitCost: quote.unitCost,
      totalCost: quote.unitCost * quantity,
    });
  }
  return proposals;
}
