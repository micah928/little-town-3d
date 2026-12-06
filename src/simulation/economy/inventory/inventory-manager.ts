import type { GoodsCatalog } from "../catalog/goods-catalog";
import type {
  InventoryItem,
  InventoryLot,
  InventoryRecord,
  InventoryReservation,
  InventoryResult,
  InventorySnapshot,
  ReceiveInput,
  StockRemoval,
} from "./inventory-types";
import { capacityAllows, storageLoadOf } from "./storage-capacity";

const UNLIMITED = Number.POSITIVE_INFINITY;

/**
 * Lots, reservations and capacity for every stock-holding location:
 * docks, warehouses, shop storerooms, workshops and households.
 * All quantities are integers and never go negative.
 */
export class InventoryManager {
  private readonly catalog: GoodsCatalog;
  private readonly inventories = new Map<string, InventoryRecord>();
  private readonly reservations = new Map<string, InventoryReservation>();
  private lotCursor = 0;
  private reservationCursor = 0;

  constructor(catalog: GoodsCatalog) {
    this.catalog = catalog;
  }

  create(input: {
    id: string;
    ownerId: string;
    locationId: string;
    capacityUnits?: number;
    capacityKg?: number;
  }): InventoryRecord {
    const existing = this.inventories.get(input.id);
    if (existing) return existing;
    const record: InventoryRecord = {
      id: input.id,
      ownerId: input.ownerId,
      locationId: input.locationId,
      capacityUnits: input.capacityUnits ?? UNLIMITED,
      capacityKg: input.capacityKg ?? UNLIMITED,
      lots: [],
      items: new Map(),
    };
    this.inventories.set(record.id, record);
    return record;
  }

  has(inventoryId: string): boolean {
    return this.inventories.has(inventoryId);
  }

  get(inventoryId: string): InventoryRecord | undefined {
    return this.inventories.get(inventoryId);
  }

  ids(): string[] {
    return [...this.inventories.keys()];
  }

  records(): InventoryRecord[] {
    return [...this.inventories.values()];
  }

  receive(inventoryId: string, input: ReceiveInput): InventoryResult<InventoryLot> {
    const record = this.inventories.get(inventoryId);
    if (!record) return { ok: false, reason: "unknown-inventory" };
    const good = this.catalog.get(input.goodsId);
    if (!good) return { ok: false, reason: "unknown-goods", detail: input.goodsId };
    if (!good.storable) return { ok: false, reason: "not-storable", detail: good.id };
    if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
      return { ok: false, reason: "invalid-quantity" };
    }
    if (!Number.isInteger(input.unitCost) || input.unitCost < 0) {
      return { ok: false, reason: "invalid-quantity", detail: "unitCost" };
    }
    const incoming = { units: input.quantity, weightKg: good.weightPerUnit * input.quantity };
    if (!capacityAllows(record, storageLoadOf(record, this.catalog), incoming)) {
      return { ok: false, reason: "capacity-exceeded", detail: record.id };
    }
    const shelfLife = input.shelfLifeMinutes ?? good.shelfLifeMinutes;
    const lot: InventoryLot = {
      id: "lot-" + String(++this.lotCursor).padStart(5, "0"),
      goodsId: good.id,
      quantity: input.quantity,
      unitCost: input.unitCost,
      receivedAt: input.atMinute,
      sourceLocationId: input.sourceLocationId,
    };
    if (shelfLife !== undefined) lot.expiresAt = input.atMinute + shelfLife;
    record.lots.push(lot);
    const item = this.itemFor(record, good.id);
    const previousValue = item.quantity * item.averageCost;
    item.quantity += input.quantity;
    item.averageCost = Math.round((previousValue + input.quantity * input.unitCost) / item.quantity);
    return { ok: true, value: { ...lot } };
  }

  reserve(
    inventoryId: string,
    goodsId: string,
    quantity: number,
    purpose = "reservation",
  ): InventoryResult<InventoryReservation> {
    const record = this.inventories.get(inventoryId);
    if (!record) return { ok: false, reason: "unknown-inventory" };
    if (!this.catalog.has(goodsId)) return { ok: false, reason: "unknown-goods", detail: goodsId };
    if (!Number.isInteger(quantity) || quantity <= 0) return { ok: false, reason: "invalid-quantity" };
    const item = this.itemFor(record, goodsId);
    if (item.quantity - item.reservedQuantity < quantity) {
      return { ok: false, reason: "insufficient-stock", detail: goodsId };
    }
    item.reservedQuantity += quantity;
    const reservation: InventoryReservation = {
      id: "res-" + String(++this.reservationCursor).padStart(5, "0"),
      inventoryId,
      goodsId,
      quantity,
      purpose,
    };
    this.reservations.set(reservation.id, reservation);
    return { ok: true, value: { ...reservation } };
  }

  reservation(reservationId: string): InventoryReservation | undefined {
    const reservation = this.reservations.get(reservationId);
    return reservation ? { ...reservation } : undefined;
  }

  release(reservationId: string): InventoryResult<InventoryReservation> {
    const reservation = this.reservations.get(reservationId);
    if (!reservation) return { ok: false, reason: "unknown-reservation" };
    this.reservations.delete(reservationId);
    const record = this.inventories.get(reservation.inventoryId);
    if (!record) return { ok: false, reason: "unknown-inventory" };
    const item = this.itemFor(record, reservation.goodsId);
    item.reservedQuantity = Math.max(0, item.reservedQuantity - reservation.quantity);
    return { ok: true, value: { ...reservation } };
  }

  /** Turns a reservation into a real stock decrease and reports the FIFO cost consumed. */
  consume(reservationId: string): InventoryResult<StockRemoval> {
    const reservation = this.reservations.get(reservationId);
    if (!reservation) return { ok: false, reason: "unknown-reservation" };
    const record = this.inventories.get(reservation.inventoryId);
    if (!record) return { ok: false, reason: "unknown-inventory" };
    const item = this.itemFor(record, reservation.goodsId);
    if (item.quantity < reservation.quantity) {
      return { ok: false, reason: "insufficient-stock", detail: reservation.goodsId };
    }
    const unitCost = this.takeLots(record, reservation.goodsId, reservation.quantity);
    item.quantity -= reservation.quantity;
    item.reservedQuantity = Math.max(0, item.reservedQuantity - reservation.quantity);
    this.reservations.delete(reservationId);
    if (item.quantity === 0) item.averageCost = 0;
    return {
      ok: true,
      value: { goodsId: reservation.goodsId, quantity: reservation.quantity, unitCost },
    };
  }

  withdraw(inventoryId: string, goodsId: string, quantity: number): InventoryResult<StockRemoval> {
    const record = this.inventories.get(inventoryId);
    if (!record) return { ok: false, reason: "unknown-inventory" };
    if (!this.catalog.has(goodsId)) return { ok: false, reason: "unknown-goods", detail: goodsId };
    if (!Number.isInteger(quantity) || quantity <= 0) return { ok: false, reason: "invalid-quantity" };
    const item = this.itemFor(record, goodsId);
    if (item.quantity - item.reservedQuantity < quantity) {
      return { ok: false, reason: "insufficient-stock", detail: goodsId };
    }
    const unitCost = this.takeLots(record, goodsId, quantity);
    item.quantity -= quantity;
    if (item.quantity === 0) item.averageCost = 0;
    return { ok: true, value: { goodsId, quantity, unitCost } };
  }

  /** Moves stock between two locations, preserving the source batch cost. */
  transfer(
    fromInventoryId: string,
    toInventoryId: string,
    goodsId: string,
    quantity: number,
    atMinute: number,
  ): InventoryResult<InventoryLot> {
    const target = this.inventories.get(toInventoryId);
    if (!target) return { ok: false, reason: "unknown-inventory", detail: toInventoryId };
    const good = this.catalog.get(goodsId);
    if (!good) return { ok: false, reason: "unknown-goods", detail: goodsId };
    const source = this.inventories.get(fromInventoryId);
    if (!source) return { ok: false, reason: "unknown-inventory", detail: fromInventoryId };
    const incoming = { units: quantity, weightKg: good.weightPerUnit * quantity };
    if (!capacityAllows(target, storageLoadOf(target, this.catalog), incoming)) {
      return { ok: false, reason: "capacity-exceeded", detail: target.id };
    }
    const withdrawn = this.withdraw(fromInventoryId, goodsId, quantity);
    if (!withdrawn.ok) return withdrawn;
    return this.receive(toInventoryId, {
      goodsId,
      quantity,
      unitCost: withdrawn.value.unitCost,
      sourceLocationId: source.locationId,
      atMinute,
    });
  }

  /** Removes spoiled batches; returns what was written off so the caller can record an event. */
  writeOffExpired(atMinute: number): InventoryLot[] {
    const written: InventoryLot[] = [];
    for (const record of this.inventories.values()) {
      for (const lot of record.lots) {
        if (lot.quantity <= 0) continue;
        if (lot.expiresAt === undefined || lot.expiresAt > atMinute) continue;
        const item = this.itemFor(record, lot.goodsId);
        item.quantity = Math.max(0, item.quantity - lot.quantity);
        if (item.quantity === 0) item.averageCost = 0;
        written.push({ ...lot });
        lot.quantity = 0;
      }
      record.lots = record.lots.filter((lot) => lot.quantity > 0);
    }
    return written;
  }

  quantityOf(inventoryId: string, goodsId: string): number {
    return this.inventories.get(inventoryId)?.items.get(goodsId)?.quantity ?? 0;
  }

  availableOf(inventoryId: string, goodsId: string): number {
    const item = this.inventories.get(inventoryId)?.items.get(goodsId);
    if (!item) return 0;
    return Math.max(0, item.quantity - item.reservedQuantity);
  }

  unitsOf(inventoryId: string): number {
    const record = this.inventories.get(inventoryId);
    return record ? storageLoadOf(record, this.catalog).units : 0;
  }

  weightOf(inventoryId: string): number {
    const record = this.inventories.get(inventoryId);
    return record ? storageLoadOf(record, this.catalog).weightKg : 0;
  }

  totalQuantity(goodsId: string): number {
    let total = 0;
    for (const record of this.inventories.values()) total += record.items.get(goodsId)?.quantity ?? 0;
    return total;
  }

  snapshot(inventoryId: string): InventorySnapshot | undefined {
    const record = this.inventories.get(inventoryId);
    if (!record) return undefined;
    const load = storageLoadOf(record, this.catalog);
    return {
      id: record.id,
      ownerId: record.ownerId,
      locationId: record.locationId,
      capacityUnits: record.capacityUnits,
      capacityKg: record.capacityKg,
      units: load.units,
      weightKg: load.weightKg,
      items: [...record.items.values()].map((item) => ({ ...item })),
      lots: record.lots.map((lot) => ({ ...lot })),
    };
  }

  snapshots(): InventorySnapshot[] {
    return this.ids().map((id) => this.snapshot(id)).filter((snapshot): snapshot is InventorySnapshot => snapshot !== undefined);
  }

  private itemFor(record: InventoryRecord, goodsId: string): InventoryItem {
    let item = record.items.get(goodsId);
    if (!item) {
      item = { goodsId, quantity: 0, reservedQuantity: 0, averageCost: 0 };
      record.items.set(goodsId, item);
    }
    return item;
  }

  /** FIFO over insertion order, which is also receipt order; returns the consumed unit cost. */
  private takeLots(record: InventoryRecord, goodsId: string, quantity: number): number {
    let remaining = quantity;
    let totalCost = 0;
    for (const lot of record.lots) {
      if (remaining === 0) break;
      if (lot.goodsId !== goodsId || lot.quantity <= 0) continue;
      const taken = Math.min(lot.quantity, remaining);
      lot.quantity -= taken;
      remaining -= taken;
      totalCost += taken * lot.unitCost;
    }
    record.lots = record.lots.filter((lot) => lot.quantity > 0);
    return quantity > 0 ? Math.round(totalCost / quantity) : 0;
  }
}
