import type { PurchaseInput, TransactionResult } from "./transaction-types";
import type { TransactionEngine } from "./transaction-engine";
import type { EconomyBusiness } from "../business/business-types";

export interface RetailSaleInput {
  business: EconomyBusiness;
  buyerId: string;
  buyerAccountId: string;
  buyerInventoryId?: string;
  goodsId: string;
  quantity: number;
  unitPrice: number;
  atMinute: number;
  transactionId?: string;
}

/**
 * A resident buying from a shop counter. The goods come out of the shop inventory and the
 * money out of the buyer account; a meal or a cup of tea is consumed on the spot, which is
 * why the buyer inventory is optional.
 */
export function sellToCustomer(engine: TransactionEngine, input: RetailSaleInput): TransactionResult {
  const purchase: PurchaseInput = {
    buyerId: input.buyerId,
    sellerId: input.business.id,
    buyerAccountId: input.buyerAccountId,
    sellerAccountId: input.business.accountId,
    sellerInventoryId: input.business.inventoryId,
    goodsId: input.goodsId,
    quantity: input.quantity,
    unitPrice: input.unitPrice,
    atMinute: input.atMinute,
    description: input.business.name + " 售出 " + input.goodsId,
    category: "sales",
  };
  if (input.buyerInventoryId !== undefined) purchase.buyerInventoryId = input.buyerInventoryId;
  if (input.transactionId !== undefined) purchase.transactionId = input.transactionId;
  return engine.purchase(purchase);
}
