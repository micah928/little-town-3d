import type { AccountManager } from "../finance/account-manager";
import type { GoodsCatalog } from "../catalog/goods-catalog";
import type { InventoryManager } from "../inventory/inventory-manager";
import type { EconomyBusiness } from "../business/business-types";
import { planRestock } from "./restock-planner";
import type { SupplierRegistry } from "./supplier-registry";
import type {
  ProcurementFailure,
  ProcurementSummary,
  PurchaseOrder,
  RestockProposal,
} from "./procurement-types";

/** The slice of the stage-5 dispatcher procurement is allowed to use. */
export interface RestockTransport {
  enqueueRestock(input: {
    type: string;
    quantity: number;
    sourceLocationId: string;
    destinationLocationId: string;
    transportMode?: "cart" | "ship";
  }): { ok: boolean; cargoId?: string; taskId?: string; reason?: string };
}

export interface ProcurementDeps {
  businesses: EconomyBusiness[];
  suppliers: SupplierRegistry;
  inventories: InventoryManager;
  accounts: AccountManager;
  catalog: GoodsCatalog;
  dispatcher: RestockTransport;
  /** Port facility that serves a building; carts and porters move between facilities. */
  facilityIdFor(buildingId: string): string | undefined;
  maxProposalsPerRun?: number;
}

export interface ProcurementResult {
  ok: boolean;
  order?: PurchaseOrder;
  reason?: ProcurementFailure;
  detail?: string;
}

const MAX_PROPOSALS_PER_RUN = 6;

/**
 * Purchase orders: money is only moved when the goods actually arrive, supplier
 * stock is reserved up front so two shops cannot buy the same sack of rice, and
 * a cancelled order releases both the reservation and the held funds.
 */
export class ProcurementSystem {
  private readonly deps: ProcurementDeps;
  private readonly orders = new Map<string, PurchaseOrder>();
  private readonly reservations = new Map<string, string>();
  private readonly holds = new Map<string, number>();
  private sequence = 0;
  private readonly stats = { created: 0, dispatched: 0, received: 0, cancelled: 0, unitsReceived: 0, spend: 0 };

  constructor(deps: ProcurementDeps) {
    this.deps = deps;
  }

  /** Scans every shop and raises orders for the shelves that ran low. */
  plan(atMinute: number): PurchaseOrder[] {
    const limit = this.deps.maxProposalsPerRun ?? MAX_PROPOSALS_PER_RUN;
    const raised: PurchaseOrder[] = [];
    for (const business of this.deps.businesses) {
      if (raised.length >= limit) break;
      if (business.operatingState === "closed") continue;
      for (const proposal of planRestock(business, this.deps.inventories, this.deps.suppliers)) {
        if (raised.length >= limit) break;
        if (this.hasOpenOrder(business.id, proposal.goodsId)) continue;
        const order = this.raise(proposal, atMinute);
        if (order) raised.push(order);
      }
    }
    return raised;
  }

  raise(proposal: RestockProposal, atMinute: number): PurchaseOrder | null {
    const buyer = this.deps.businesses.find((business) => business.id === proposal.businessId);
    if (!buyer) return null;
    const supplier = this.deps.suppliers.all().find((business) => business.id === proposal.supplierId);
    if (!supplier) return null;
    if (!Number.isInteger(proposal.quantity) || proposal.quantity <= 0) return null;
    if (!this.deps.catalog.has(proposal.goodsId)) return null;
    // A shop buys only what its till can cover: shrinking the order beats
    // cancelling one every half hour because the money was never there.
    const affordable = this.affordableQuantity(buyer, proposal.unitCost);
    if (affordable <= 0) return null;
    const quantity = Math.min(proposal.quantity, affordable);
    const proposalWithQuantity: RestockProposal = {
      ...proposal,
      quantity,
      totalCost: quantity * proposal.unitCost,
    };

    this.sequence += 1;
    const order: PurchaseOrder = {
      id: `purchase-${String(this.sequence).padStart(5, "0")}`,
      buyerBusinessId: buyer.id,
      supplierId: supplier.id,
      goodsId: proposalWithQuantity.goodsId,
      quantity: proposalWithQuantity.quantity,
      unitCost: proposalWithQuantity.unitCost,
      totalCost: proposalWithQuantity.totalCost,
      status: "draft",
      createdAt: atMinute,
    };
    this.orders.set(order.id, order);
    this.stats.created += 1;
    const approved = this.approve(order, atMinute);
    return approved.ok ? order : null;
  }

  private affordableQuantity(business: EconomyBusiness, unitCost: number): number {
    if (unitCost <= 0) return 0;
    const held = this.holds.get(business.accountId) ?? 0;
    const cash = this.deps.accounts.balanceOf(business.accountId) - held;
    return cash <= 0 ? 0 : Math.floor(cash / unitCost);
  }

  approve(order: PurchaseOrder, atMinute: number): ProcurementResult {
    const buyer = this.deps.businesses.find((business) => business.id === order.buyerBusinessId);
    const supplier = this.deps.suppliers.all().find((business) => business.id === order.supplierId);
    if (!buyer) return this.cancelOrder(order, "unknown-business", atMinute);
    if (!supplier) return this.cancelOrder(order, "unknown-supplier", atMinute);

    const held = this.holds.get(buyer.accountId) ?? 0;
    const balance = this.deps.accounts.balanceOf(buyer.accountId);
    if (balance - held < order.totalCost) return this.cancelOrder(order, "insufficient-funds", atMinute);

    const reserved = this.deps.inventories.reserve(
      supplier.inventoryId,
      order.goodsId,
      order.quantity,
      "purchase-order:" + order.id,
    );
    if (!reserved.ok) return this.cancelOrder(order, "insufficient-supplier-stock", atMinute);
    this.reservations.set(order.id, reserved.value.id);

    const sourceFacility = this.deps.facilityIdFor(supplier.buildingId);
    const destinationFacility = this.deps.facilityIdFor(buyer.buildingId);
    if (!sourceFacility || !destinationFacility) {
      this.releaseReservation(order.id);
      return this.cancelOrder(order, "no-transport", atMinute);
    }
    // Supplier and buyer mapped to the same shared yard: there is nothing to haul,
    // so the goods change hands on the spot instead of waiting for a cart forever.
    if (sourceFacility === destinationFacility) {
      return this.handOverInYard(order, buyer, supplier, atMinute);
    }
    const goods = this.deps.catalog.require(order.goodsId);
    const queued = this.deps.dispatcher.enqueueRestock({
      type: goods.freightType ?? "goods",
      quantity: order.quantity,
      sourceLocationId: sourceFacility,
      destinationLocationId: destinationFacility,
      transportMode: "cart",
    });
    if (!queued.ok) {
      this.releaseReservation(order.id);
      return this.cancelOrder(order, "no-transport", atMinute);
    }
    this.holds.set(buyer.accountId, held + order.totalCost);
    order.status = "dispatched";
    order.approvedAt = atMinute;
    order.dispatchedAt = atMinute;
    order.cargoId = queued.cargoId;
    order.transportTaskId = queued.taskId;
    this.stats.dispatched += 1;
    return { ok: true, order: { ...order } };
  }

  /**
   * Both parties share one yard, so stock and cash settle immediately.
   * The reservation is consumed first: `withdraw` would refuse the reserved units,
   * and the buyer's storeroom may reject the load, in which case the goods go back.
   */
  private handOverInYard(
    order: PurchaseOrder,
    buyer: EconomyBusiness,
    supplier: EconomyBusiness,
    atMinute: number,
  ): ProcurementResult {
    const reservationId = this.reservations.get(order.id);
    if (!reservationId) return this.cancelOrder(order, "insufficient-supplier-stock", atMinute);
    const consumed = this.deps.inventories.consume(reservationId);
    if (!consumed.ok) return this.cancelOrder(order, "insufficient-supplier-stock", atMinute);
    this.reservations.delete(order.id);
    const received = this.deps.inventories.receive(buyer.inventoryId, {
      goodsId: order.goodsId,
      quantity: order.quantity,
      unitCost: consumed.value.unitCost,
      sourceLocationId: supplier.buildingId,
      atMinute,
    });
    if (!received.ok) {
      this.deps.inventories.receive(supplier.inventoryId, {
        goodsId: order.goodsId,
        quantity: order.quantity,
        unitCost: consumed.value.unitCost,
        sourceLocationId: buyer.buildingId,
        atMinute,
      });
      return this.cancelOrder(order, "no-storage:" + received.reason, atMinute);
    }
    const paid = this.deps.accounts.transfer({
      fromAccountId: buyer.accountId,
      toAccountId: supplier.accountId,
      amount: order.totalCost,
      category: "procurement",
      transactionId: `po:${order.id}:payment`,
      atMinute,
      description: `采购 ${order.goodsId} × ${order.quantity}`,
    });
    if (!paid.ok) return this.cancelOrder(order, "insufficient-funds", atMinute);
    order.status = "received";
    order.approvedAt = atMinute;
    order.receivedAt = atMinute;
    this.stats.received += 1;
    this.stats.unitsReceived += order.quantity;
    this.stats.spend += order.totalCost;
    return { ok: true, order: { ...order } };
  }

  /** Books a delivered cart in: goods into the shop, money to the supplier. */
  receive(orderId: string, atMinute: number): ProcurementResult {
    const order = this.orders.get(orderId);
    if (!order) return { ok: false, reason: "unknown-business" };
    if (order.status === "received" || order.status === "cancelled") return { ok: false, reason: "not-required" };
    const buyer = this.deps.businesses.find((business) => business.id === order.buyerBusinessId);
    const supplier = this.deps.suppliers.all().find((business) => business.id === order.supplierId);
    if (!buyer || !supplier) return this.cancelOrder(order, buyer ? "unknown-supplier" : "unknown-business", atMinute);

    const received = this.deps.inventories.receive(buyer.inventoryId, {
      goodsId: order.goodsId,
      quantity: order.quantity,
      unitCost: order.unitCost,
      sourceLocationId: supplier.buildingId,
      atMinute,
    });
    if (!received.ok) return this.cancelOrder(order, "no-storage:" + received.reason, atMinute);

    const consumed = this.consumeReservation(order.id);
    if (!consumed) {
      // The reservation should still be there; put nothing on the shelf twice.
      return this.cancelOrder(order, "insufficient-supplier-stock", atMinute);
    }

    const paid = this.deps.accounts.transfer({
      fromAccountId: buyer.accountId,
      toAccountId: supplier.accountId,
      amount: order.totalCost,
      category: "procurement",
      transactionId: `po:${order.id}:payment`,
      atMinute,
      description: `采购 ${order.goodsId} × ${order.quantity}`,
    });
    if (!paid.ok) return this.cancelOrder(order, "insufficient-funds", atMinute);

    const held = this.holds.get(buyer.accountId) ?? 0;
    this.holds.set(buyer.accountId, Math.max(0, held - order.totalCost));
    order.status = "received";
    order.receivedAt = atMinute;
    this.stats.received += 1;
    this.stats.unitsReceived += order.quantity;
    this.stats.spend += order.totalCost;
    return { ok: true, order: { ...order } };
  }

  cancel(orderId: string, reason: string, atMinute: number): ProcurementResult {
    const order = this.orders.get(orderId);
    if (!order) return { ok: false, reason: "unknown-business" };
    return this.cancelOrder(order, reason, atMinute);
  }

  list(limit = 40): PurchaseOrder[] {
    return [...this.orders.values()].slice(-limit).map((order) => ({ ...order }));
  }

  of(id: string): PurchaseOrder | undefined {
    const order = this.orders.get(id);
    return order ? { ...order } : undefined;
  }

  /** Looks an order up by the cargo a stage-5 cart is carrying. */
  findByCargoId(cargoId: string): PurchaseOrder | undefined {
    for (const order of this.orders.values()) {
      if (order.cargoId === cargoId && order.status !== "cancelled") return { ...order };
    }
    return undefined;
  }

  open(): PurchaseOrder[] {
    return [...this.orders.values()]
      .filter((order) => order.status !== "received" && order.status !== "cancelled")
      .map((order) => ({ ...order }));
  }

  heldFor(accountId: string): number {
    return this.holds.get(accountId) ?? 0;
  }

  summary(): ProcurementSummary {
    return {
      created: this.stats.created,
      dispatched: this.stats.dispatched,
      received: this.stats.received,
      cancelled: this.stats.cancelled,
      unitsReceived: this.stats.unitsReceived,
      spend: this.stats.spend,
      open: this.open().length,
    };
  }

  private cancelOrder(order: PurchaseOrder, reason: string, atMinute: number): ProcurementResult {
    if (order.status === "received" || order.status === "cancelled") {
      return { ok: false, reason: "not-required" };
    }
    this.releaseReservation(order.id);
    const buyer = this.deps.businesses.find((business) => business.id === order.buyerBusinessId);
    if (buyer) {
      const held = this.holds.get(buyer.accountId) ?? 0;
      this.holds.set(buyer.accountId, Math.max(0, held - order.totalCost));
    }
    order.status = "cancelled";
    order.failureReason = reason;
    this.stats.cancelled += 1;
    return { ok: false, order: { ...order }, reason: reason as ProcurementFailure, detail: String(atMinute) };
  }

  private releaseReservation(orderId: string): void {
    const reservationId = this.reservations.get(orderId);
    if (!reservationId) return;
    this.deps.inventories.release(reservationId);
    this.reservations.delete(orderId);
  }

  private consumeReservation(orderId: string): boolean {
    const reservationId = this.reservations.get(orderId);
    if (!reservationId) return false;
    const result = this.deps.inventories.consume(reservationId);
    if (!result.ok) return false;
    this.reservations.delete(orderId);
    return true;
  }

  private hasOpenOrder(businessId: string, goodsId: string): boolean {
    for (const order of this.orders.values()) {
      if (order.buyerBusinessId !== businessId || order.goodsId !== goodsId) continue;
      if (order.status !== "received" && order.status !== "cancelled") return true;
    }
    return false;
  }
}