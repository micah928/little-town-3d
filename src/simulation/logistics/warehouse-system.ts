import type { FreightCargo } from "./logistics-types";

export interface CargoStack {
  type: string;
  quantity: number;
  weight: number;
  cargoIds: string[];
}

/** Inventory per facility. Pure bookkeeping: nothing here touches rendering. */
export class WarehouseSystem {
  private readonly stacks = new Map<string, Map<string, CargoStack>>();
  private readonly capacity = new Map<string, number>();
  private readonly entries = new Map<string, { facilityId: string; type: string; quantity: number; weight: number }>();

  setCapacity(facilityId: string, capacity: number): void {
    this.capacity.set(facilityId, capacity);
  }

  store(facilityId: string, cargo: FreightCargo): boolean {
    const stored = this.stacks.get(facilityId) ?? new Map<string, CargoStack>();
    const stack = stored.get(cargo.type) ?? { type: cargo.type, quantity: 0, weight: 0, cargoIds: [] };
    const limit = this.capacity.get(facilityId) ?? Number.POSITIVE_INFINITY;
    if (this.weightAt(facilityId) + cargo.weight > limit) return false;
    stack.quantity += cargo.quantity;
    stack.weight = Math.round((stack.weight + cargo.weight) * 100) / 100;
    stack.cargoIds.push(cargo.id);
    this.entries.set(cargo.id, {
      facilityId,
      type: cargo.type,
      quantity: cargo.quantity,
      weight: cargo.weight,
    });
    stored.set(cargo.type, stack);
    this.stacks.set(facilityId, stored);
    return true;
  }

  take(facilityId: string, cargoId: string): CargoStack | null {
    const stored = this.stacks.get(facilityId);
    if (!stored) return null;
    const entry = this.entries.get(cargoId);
    for (const [type, stack] of stored) {
      const index = stack.cargoIds.indexOf(cargoId);
      if (index < 0) continue;
      stack.cargoIds.splice(index, 1);
      stack.quantity = Math.max(0, stack.quantity - (entry?.quantity ?? 0));
      stack.weight = Math.round(Math.max(0, stack.weight - (entry?.weight ?? 0)) * 100) / 100;
      if (stack.cargoIds.length === 0) stored.delete(type);
      else stored.set(type, stack);
      this.entries.delete(cargoId);
      return { ...stack, cargoIds: [...stack.cargoIds] };
    }
    return null;
  }

  inventory(facilityId: string): CargoStack[] {
    return [...(this.stacks.get(facilityId)?.values() ?? [])].map((stack) => ({ ...stack, cargoIds: [...stack.cargoIds] }));
  }

  weightAt(facilityId: string): number {
    return this.inventory(facilityId).reduce((sum, stack) => sum + stack.weight, 0);
  }

  totalWeight(): number {
    let total = 0;
    for (const facilityId of this.stacks.keys()) total += this.weightAt(facilityId);
    return Math.round(total * 100) / 100;
  }

  facilityIds(): string[] {
    return [...this.stacks.keys()];
  }
}
