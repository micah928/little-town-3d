import type { AccountManager } from "../finance/account-manager";
import type { GoodsCatalog } from "../catalog/goods-catalog";
import type { InventoryManager } from "../inventory/inventory-manager";
import type { EconomyBusiness } from "../business/business-types";
import type { RestockTransport } from "./procurement-system";

export type SupplyOrderStatus = "ordered" | "in_transit" | "received" | "cancelled";

/**
 * A river shipment entering the city. Upstream merchants are outside the walk
 * network, so their goods first appear at a dock yard and then travel inland by
 * cart: the stage-5 dispatcher moves the cargo, the warehouse pays on delivery.
 */
export interface SupplyOrder {
  id: string;
  warehouseId: string;
  goodsId: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
  status: SupplyOrderStatus;
  createdAt: number;
  receivedAt?: number;
  dockFacilityId: string;
  transportTaskId?: string;
  cargoId?: string;
  failureReason?: string;
}

export interface ExternalSupplyDeps {
  warehouses: EconomyBusiness[];
  inventories: InventoryManager;
  accounts: AccountManager;
  catalog: GoodsCatalog;
  dispatcher: RestockTransport;
  facilityIdFor(buildingId: string): string | undefined;
  dockFacilityIds: string[];
  operatorAccountId: string;
  maxOrdersPerRun?: number;
}

export interface ExternalSupplySummary {
  ordered: number;
  received: number;
  cancelled: number;
  unitsReceived: number;
  spend: number;
  open: number;
}

const MAX_ORDERS_PER_RUN = 4;

export class ExternalSupplySystem {
  private readonly deps: ExternalSupplyDeps;
  private readonly orders = new Map<string, SupplyOrder>();
  private sequence = 0;
  private cursor = 0;
  /** Money already promised to shipments that have not landed yet. */
  private readonly committed = new Map<string, number>();
  private readonly stats = { ordered: 0, received: 0, cancelled: 0, unitsReceived: 0, spend: 0 };

  constructor(deps: ExternalSupplyDeps) {
    this.deps = deps;
  }

  /** Orders what the warehouses are short of, ship lot by ship lot. */
  plan(atMinute: number): SupplyOrder[] {
    const raised: SupplyOrder[] = [];
    const limit = this.deps.maxOrdersPerRun ?? MAX_ORDERS_PER_RUN;
    for (const warehouse of this.deps.warehouses) {
      if (warehouse.operatingState === "closed") continue;
      const destination = this.deps.facilityIdFor(warehouse.buildingId);
      if (destination === undefined) continue;
      for (const rule of warehouse.restockRules) {
        if (raised.length >= limit) return raised;
        if (this.hasOpenOrder(warehouse.id, rule.goodsId)) continue;
        const available = this.deps.inventories.availableOf(warehouse.inventoryId, rule.goodsId);
        if (available > rule.safetyStock) continue;
        const goods = this.deps.catalog.get(rule.goodsId);
        if (!goods || !goods.storable) continue;
        const unitCost = Math.max(1, goods.wholesalePrice);
        // The warehouse can only pay for what its till covers; a smaller shipment
        // is better than an order that dies at the dock.
        const cash = this.deps.accounts.balanceOf(warehouse.accountId) - (this.committed.get(warehouse.id) ?? 0);
        const affordable = Math.floor(cash / unitCost);
        if (affordable <= 0) continue;
        const quantity = Math.min(Math.max(1, Math.ceil(rule.targetStock - available)), affordable);
        const dockFacilityId = this.deps.dockFacilityIds[this.cursor % this.deps.dockFacilityIds.length];
        if (dockFacilityId === undefined) continue;
        this.cursor += 1;
        this.sequence += 1;
        const order: SupplyOrder = {
          id: `supply-${String(this.sequence).padStart(5, "0")}`,
          warehouseId: warehouse.id,
          goodsId: rule.goodsId,
          quantity,
          unitCost,
          totalCost: unitCost * quantity,
          status: "ordered",
          createdAt: atMinute,
          dockFacilityId,
        };
        const enqueued = this.deps.dispatcher.enqueueRestock({
          type: goods.freightType ?? "goods",
          quantity,
          sourceLocationId: dockFacilityId,
          destinationLocationId: destination,
          transportMode: "cart",
        });
        if (!enqueued.ok) {
          order.status = "cancelled";
          order.failureReason = enqueued.reason ?? "no-transport";
          this.stats.cancelled += 1;
          this.orders.set(order.id, order);
          continue;
        }
        order.status = "in_transit";
        order.transportTaskId = enqueued.taskId;
        order.cargoId = enqueued.cargoId;
        this.committed.set(warehouse.id, (this.committed.get(warehouse.id) ?? 0) + order.totalCost);
        this.orders.set(order.id, order);
        this.stats.ordered += 1;
        raised.push(order);
      }
    }
    return raised;
  }

  findByCargoId(cargoId: string): SupplyOrder | undefined {
    for (const order of this.orders.values()) {
      if (order.cargoId === cargoId && order.status === "in_transit") return { ...order };
    }
    return undefined;
  }

  /** Pays the upstream merchant once the carts actually reach the warehouse. */
  receive(orderId: string, atMinute: number): { ok: boolean; reason?: string } {
    const order = this.orders.get(orderId);
    if (!order) return { ok: false, reason: "unknown-order" };
    if (order.status === "received" || order.status === "cancelled") return { ok: false, reason: "not-required" };
    const warehouse = this.findWarehouse(order.warehouseId);
    if (!warehouse) return this.cancelOrder(order, "unknown-warehouse");
    const stored = this.deps.inventories.receive(warehouse.inventoryId, {
      goodsId: order.goodsId,
      quantity: order.quantity,
      unitCost: order.unitCost,
      sourceLocationId: order.dockFacilityId,
      atMinute,
    });
    if (!stored.ok) return this.cancelOrder(order, `no-storage:${stored.reason}`);
    const paid = this.deps.accounts.transfer({
      fromAccountId: warehouse.accountId,
      toAccountId: this.deps.operatorAccountId,
      amount: order.totalCost,
      category: "procurement",
      transactionId: `supply:${order.id}:payment`,
      atMinute,
      description: `${warehouse.name} 外来货价款`,
    });
    if (!paid.ok) return this.cancelOrder(order, `insufficient-funds:${paid.detail ?? ""}`);
    order.status = "received";
    order.receivedAt = atMinute;
    this.committed.set(order.warehouseId, Math.max(0, (this.committed.get(order.warehouseId) ?? 0) - order.totalCost));
    this.stats.received += 1;
    this.stats.unitsReceived += order.quantity;
    this.stats.spend += order.totalCost;
    return { ok: true };
  }

  list(limit = 40): SupplyOrder[] {
    return [...this.orders.values()].slice(-limit).map((order) => ({ ...order }));
  }

  summary(): ExternalSupplySummary {
    let open = 0;
    for (const order of this.orders.values()) if (order.status === "ordered" || order.status === "in_transit") open += 1;
    return { ...this.stats, open };
  }

  private cancelOrder(order: SupplyOrder, reason: string): { ok: boolean; reason: string } {
    if (order.status !== "cancelled") {
      this.committed.set(order.warehouseId, Math.max(0, (this.committed.get(order.warehouseId) ?? 0) - order.totalCost));
    }
    order.status = "cancelled";
    order.failureReason = reason;
    this.stats.cancelled += 1;
    return { ok: false, reason };
  }

  private hasOpenOrder(warehouseId: string, goodsId: string): boolean {
    for (const order of this.orders.values()) {
      if (order.warehouseId !== warehouseId || order.goodsId !== goodsId) continue;
      if (order.status === "ordered" || order.status === "in_transit") return true;
    }
    return false;
  }

  private findWarehouse(id: string): EconomyBusiness | undefined {
    return this.deps.warehouses.find((business) => business.id === id);
  }
}
