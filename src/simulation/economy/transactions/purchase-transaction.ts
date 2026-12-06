import type { TransactionEngine } from "./transaction-engine";
import type { TransactionResult } from "./transaction-types";
import type { EconomyBusiness } from "../business/business-types";

export interface ShopPurchaseInput {
  business: EconomyBusiness;
  supplierId: string;
  supplierAccountId: string;
  supplierInventoryId: string;
  goodsId: string;
  quantity: number;
  unitPrice: number;
  atMinute: number;
  transactionId?: string;
}

/**
 * A shop buying stock from a wholesaler. The goods land in the shop inventory, so the
 * purchase can be sold on later; the money leaves the shop account immediately.
 */
export function purchaseStock(engine: TransactionEngine, input: ShopPurchaseInput): TransactionResult {
  return engine.purchase({
    buyerId: input.business.id,
    sellerId: input.supplierId,
    buyerAccountId: input.business.accountId,
    sellerAccountId: input.supplierAccountId,
    sellerInventoryId: input.supplierInventoryId,
    buyerInventoryId: input.business.inventoryId,
    goodsId: input.goodsId,
    quantity: input.quantity,
    unitPrice: input.unitPrice,
    atMinute: input.atMinute,
    transactionId: input.transactionId ?? "purchase:" + input.business.id + ":" + input.goodsId + ":" + input.atMinute,
    description: input.business.name + " 进货 " + input.goodsId,
    category: "procurement",
  });
}
