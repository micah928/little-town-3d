/** One received batch. Stock leaves a lot in FIFO order. */
export interface InventoryLot {
  id: string;
  goodsId: string;
  quantity: number;
  unitCost: number;
  receivedAt: number;
  expiresAt?: number;
  sourceLocationId: string;
}

export interface InventoryItem {
  goodsId: string;
  quantity: number;
  reservedQuantity: number;
  averageCost: number;
}

export interface InventoryReservation {
  id: string;
  inventoryId: string;
  goodsId: string;
  quantity: number;
  purpose: string;
}

export interface InventoryRecord {
  id: string;
  ownerId: string;
  locationId: string;
  capacityUnits: number;
  capacityKg: number;
  lots: InventoryLot[];
  items: Map<string, InventoryItem>;
}

/** Serialisable projection handed to the UI; the record itself holds a Map. */
export interface InventorySnapshot {
  id: string;
  ownerId: string;
  locationId: string;
  capacityUnits: number;
  capacityKg: number;
  units: number;
  weightKg: number;
  items: InventoryItem[];
  lots: InventoryLot[];
}

export type InventoryFailure =
  | "unknown-inventory"
  | "unknown-goods"
  | "not-storable"
  | "invalid-quantity"
  | "insufficient-stock"
  | "capacity-exceeded"
  | "unknown-reservation";

export interface InventoryOk<T> {
  ok: true;
  value: T;
}

export interface InventoryError {
  ok: false;
  reason: InventoryFailure;
  detail?: string;
}

export type InventoryResult<T> = InventoryOk<T> | InventoryError;

export interface ReceiveInput {
  goodsId: string;
  quantity: number;
  unitCost: number;
  sourceLocationId: string;
  atMinute: number;
  /** Overrides the catalog shelf life when a supplier ships a shorter-dated batch. */
  shelfLifeMinutes?: number;
}

export interface StockRemoval {
  goodsId: string;
  quantity: number;
  unitCost: number;
}
