import type { GoodsCatalog } from "../catalog/goods-catalog";
import type { InventoryRecord } from "./inventory-types";

export interface StorageLoad {
  units: number;
  weightKg: number;
}

export interface StorageCapacity {
  capacityUnits: number;
  capacityKg: number;
}

/** Current units and weight held by one inventory. */
export function storageLoadOf(record: InventoryRecord, catalog: GoodsCatalog): StorageLoad {
  let units = 0;
  let weightKg = 0;
  for (const lot of record.lots) {
    if (lot.quantity <= 0) continue;
    units += lot.quantity;
    const good = catalog.get(lot.goodsId);
    weightKg += (good?.weightPerUnit ?? 0) * lot.quantity;
  }
  return { units, weightKg };
}

export function capacityAllows(record: InventoryRecord, load: StorageLoad, incoming: StorageLoad): boolean {
  if (record.capacityUnits !== Number.POSITIVE_INFINITY && load.units + incoming.units > record.capacityUnits) {
    return false;
  }
  if (record.capacityKg !== Number.POSITIVE_INFINITY && load.weightKg + incoming.weightKg > record.capacityKg) {
    return false;
  }
  return true;
}

export function capacityHeadroom(record: InventoryRecord, load: StorageLoad): StorageLoad {
  return {
    units: record.capacityUnits === Number.POSITIVE_INFINITY ? Number.POSITIVE_INFINITY : record.capacityUnits - load.units,
    weightKg: record.capacityKg === Number.POSITIVE_INFINITY ? Number.POSITIVE_INFINITY : record.capacityKg - load.weightKg,
  };
}

export function capacityStatus(record: InventoryRecord, load: StorageLoad): "ample" | "tight" | "full" {
  const headroom = capacityHeadroom(record, load);
  if (headroom.units <= 0 || headroom.weightKg <= 0) return "full";
  if (record.capacityUnits !== Number.POSITIVE_INFINITY && headroom.units / record.capacityUnits < 0.15) return "tight";
  if (record.capacityKg !== Number.POSITIVE_INFINITY && headroom.weightKg / record.capacityKg < 0.15) return "tight";
  return "ample";
}
