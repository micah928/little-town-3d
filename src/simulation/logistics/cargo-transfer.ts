import type { FreightCargo } from "./logistics-types";
import { freightType } from "./freight-types";

/** A cargo pile is "bulk" (shovelled) or "crate" (hand-carried). */
export function cargoClass(cargo: FreightCargo): "bulk" | "crate" {
  return freightType(cargo.type).kind;
}

export function cargoWeight(quantity: number, type: string): number {
  return Math.round(quantity * freightType(type).weightPerUnit * 100) / 100;
}

export function cargoLabel(cargo: FreightCargo): string {
  return freightType(cargo.type).label;
}

/** Splits a pile so one cart can carry what it can hold. */
export function splitCargo(cargo: FreightCargo, capacity: number): { carried: number; remaining: number } {
  const unit = Math.max(0.1, freightType(cargo.type).weightPerUnit);
  const maxUnits = Math.floor(capacity / unit);
  const carried = Math.max(0, Math.min(cargo.quantity, maxUnits));
  return { carried, remaining: cargo.quantity - carried };
}
