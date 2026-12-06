import type { GoodsCatalog } from "../catalog/goods-catalog";
import type { InventoryManager } from "../inventory/inventory-manager";
import type { EconomyBusiness } from "../business/business-types";
import type { RecipeBook } from "./recipe-manager";
import type {
  ProductionFailure,
  ProductionOrder,
  ProductionResult,
} from "./production-types";

export interface ProductionDeps {
  catalog: GoodsCatalog;
  recipes: RecipeBook;
  inventories: InventoryManager;
}

export interface StartProductionInput {
  business: EconomyBusiness;
  recipeId: string;
  /** Requested output quantity; rounded up to whole recipe runs. */
  quantity: number;
  atMinute: number;
  workerOnDuty: boolean;
}

interface Reservation {
  goodsId: string;
  reservationId: string;
  quantity: number;
}

interface RunningOrder {
  order: ProductionOrder;
  businessId: string;
  inventoryId: string;
  locationId: string;
  completesAtMinute: number;
  produced: number;
  reservations: Reservation[];
}

export interface ProductionSummary {
  started: number;
  completed: number;
  failed: number;
  cancelled: number;
  unitsProduced: number;
  materialsConsumed: number;
}

/**
 * Runs recipes inside a business: materials are reserved when the run starts,
 * consumed and replaced by the finished good when it finishes. A run that
 * cannot start leaves no reservation, and a finished run can never run twice.
 */
export class ProductionEngine {
  private readonly deps: ProductionDeps;
  private readonly orders = new Map<string, RunningOrder>();
  private sequence = 0;
  private readonly stats = { started: 0, completed: 0, failed: 0, cancelled: 0, unitsProduced: 0, materialsConsumed: 0 };
  private readonly history: ProductionOrder[] = [];

  constructor(deps: ProductionDeps) {
    this.deps = deps;
  }

  start(input: StartProductionInput): ProductionResult<ProductionOrder> {
    const recipe = this.deps.recipes.get(input.recipeId);
    if (!recipe) return this.fail("unknown-recipe", input.recipeId);
    if (!input.business.recipeIds.includes(recipe.id)) return this.fail("unknown-recipe", recipe.id);
    if (!Number.isInteger(input.quantity) || input.quantity <= 0) return this.fail("invalid-quantity", String(input.quantity));
    if (input.business.operatingState === "closed" || input.business.operatingState === "closing") {
      return this.fail("closed", input.business.id);
    }
    if (!input.workerOnDuty) return this.fail("no-worker", input.business.id);

    const produced = Math.ceil(input.quantity / recipe.outputQuantity) * recipe.outputQuantity;
    const runs = produced / recipe.outputQuantity;
    const inventoryId = input.business.inventoryId;
    const reservations: Reservation[] = [];
    let inputCost = 0;

    for (const material of recipe.inputGoods) {
      const needed = material.quantity * runs;
      const reserved = this.deps.inventories.reserve(inventoryId, material.goodsId, needed, "production");
      if (!reserved.ok) {
        for (const entry of reservations) this.deps.inventories.release(entry.reservationId);
        return this.fail("missing-inputs", material.goodsId);
      }
      const record = this.deps.inventories.get(inventoryId);
      const unitCost = record?.items.get(material.goodsId)?.averageCost ?? 0;
      inputCost += unitCost * needed;
      reservations.push({ goodsId: material.goodsId, reservationId: reserved.value.id, quantity: needed });
    }

    this.sequence += 1;
    const order: ProductionOrder = {
      id: `po-${String(this.sequence).padStart(5, "0")}`,
      businessId: input.business.id,
      recipeId: recipe.id,
      outputQuantity: produced,
      status: "processing",
      createdAtMinute: input.atMinute,
      startedAt: input.atMinute,
      inputCost,
    };
    this.orders.set(order.id, {
      order,
      businessId: input.business.id,
      inventoryId,
      locationId: input.business.locationId,
      completesAtMinute: input.atMinute + recipe.productionMinutes * runs,
      produced,
      reservations,
    });
    this.stats.started += 1;
    return { ok: true, value: { ...order } };
  }

  /** Completes every order whose cooking time has elapsed. */
  advance(atMinute: number): ProductionOrder[] {
    const finished: ProductionOrder[] = [];
    for (const running of this.orders.values()) {
      if (running.order.status !== "processing") continue;
      if (atMinute < running.completesAtMinute) continue;
      const recipe = this.deps.recipes.get(running.order.recipeId);
      if (!recipe) {
        this.markFailed(running, "unknown-recipe");
        continue;
      }
      let cost = 0;
      let failed = false;
      for (const entry of running.reservations) {
        const consumed = this.deps.inventories.consume(entry.reservationId);
        if (!consumed.ok) {
          failed = true;
          break;
        }
        cost += consumed.value.unitCost * consumed.value.quantity;
        this.stats.materialsConsumed += consumed.value.quantity;
      }
      if (failed) {
        for (const entry of running.reservations) this.deps.inventories.release(entry.reservationId);
        this.markFailed(running, "missing-inputs");
        continue;
      }
      running.order.inputCost = cost;
      // Services (a plated dish, a pot of tea) are consumed at the counter and
      // are never stored, so a service recipe ends with the batch served.
      const output = this.deps.catalog.get(recipe.outputGoodsId);
      if (output?.storable !== false) {
        const received = this.deps.inventories.receive(running.inventoryId, {
          goodsId: recipe.outputGoodsId,
          quantity: running.produced,
          unitCost: Math.max(1, Math.round(cost / Math.max(1, running.produced))),
          sourceLocationId: running.locationId,
          atMinute,
        });
        if (!received.ok) {
          this.markFailed(running, "missing-inputs");
          continue;
        }
      }
      running.order.status = "completed";
      running.order.completedAt = atMinute;
      this.stats.completed += 1;
      this.stats.unitsProduced += running.produced;
      const done: ProductionOrder = { ...running.order };
      this.history.push(done);
      finished.push(done);
    }
    for (const order of finished) this.orders.delete(order.id);
    return finished;
  }

  cancel(orderId: string, atMinute: number, reason?: string): ProductionOrder | undefined {
    const running = this.orders.get(orderId);
    if (!running || running.order.status !== "processing") return undefined;
    for (const entry of running.reservations) this.deps.inventories.release(entry.reservationId);
    running.order.status = "cancelled";
    running.order.completedAt = atMinute;
    running.order.failureReason = reason ?? "cancelled";
    this.stats.cancelled += 1;
    const cancelled = { ...running.order };
    this.history.push(cancelled);
    this.orders.delete(orderId);
    return cancelled;
  }

  get(orderId: string): ProductionOrder | undefined {
    const running = this.orders.get(orderId);
    if (running) return { ...running.order };
    return this.history.find((order) => order.id === orderId);
  }

  active(): ProductionOrder[] {
    return [...this.orders.values()].map((running) => ({ ...running.order }));
  }

  list(limit = 40): ProductionOrder[] {
    const all = [...this.history, ...[...this.orders.values()].map((running) => running.order)];
    return all.slice(-limit).map((order) => ({ ...order }));
  }

  summary(): ProductionSummary {
    return { ...this.stats };
  }

  private markFailed(running: RunningOrder, reason: ProductionFailure): void {
    running.order.status = "failed";
    running.order.failureReason = reason;
    this.stats.failed += 1;
    this.history.push({ ...running.order });
    this.orders.delete(running.order.id);
  }

  private fail(reason: ProductionFailure, detail?: string): ProductionResult<ProductionOrder> {
    return { ok: false, reason, ...(detail === undefined ? {} : { detail }) };
  }
}
