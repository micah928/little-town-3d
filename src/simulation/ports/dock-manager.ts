import type { WorldPoint3 } from "../../world/coordinates";
import { DOCK_ARRIVAL_RADIUS } from "../../world/waterway/dock-slots";
import type { DockingSlot } from "../../world/waterway/waterway-types";

export { DOCK_ARRIVAL_RADIUS };

export interface BerthState {
  slotId: string;
  boatId: string;
  since: number;
}

/** Slot bookkeeping for the whole river: one boat per berth. */
export class DockManager {
  private readonly occupancy = new Map<string, string>();
  private readonly reservations = new Map<string, string>();
  private readonly berths = new Map<string, BerthState>();

  isFree(slotId: string): boolean {
    return !this.occupancy.has(slotId) && !this.reservations.has(slotId);
  }

  /** True when the slot is not held by a different boat, moored or en route. */
  isAvailableFor(slotId: string, boatId: string): boolean {
    const occupant = this.occupancy.get(slotId);
    if (occupant && occupant !== boatId) return false;
    const reserved = this.reservations.get(slotId);
    return !reserved || reserved === boatId;
  }

  occupant(slotId: string): string | null {
    return this.occupancy.get(slotId) ?? null;
  }

  reservedBy(slotId: string): string | null {
    return this.reservations.get(slotId) ?? null;
  }

  /**
   * Holds a berth for a boat that is still sailing towards it. Without this a
   * second dispatch can pick the same free slot during the approach window.
   */
  reserve(slotId: string, boatId: string): boolean {
    if (!this.isAvailableFor(slotId, boatId)) return false;
    this.reservations.set(slotId, boatId);
    return true;
  }

  releaseReservation(boatId: string): string | null {
    for (const [slotId, holder] of this.reservations) {
      if (holder !== boatId) continue;
      this.reservations.delete(slotId);
      return slotId;
    }
    return null;
  }

  occupy(slotId: string, boatId: string, minute: number): boolean {
    const current = this.occupancy.get(slotId);
    if (current && current !== boatId) return false;
    const reserved = this.reservations.get(slotId);
    if (reserved && reserved !== boatId) return false;
    this.reservations.delete(slotId);
    this.occupancy.set(slotId, boatId);
    this.berths.set(boatId, { slotId, boatId, since: minute });
    return true;
  }

  release(boatId: string): string | null {
    this.releaseReservation(boatId);
    const berth = this.berths.get(boatId);
    if (!berth) return null;
    this.berths.delete(boatId);
    if (this.occupancy.get(berth.slotId) === boatId) this.occupancy.delete(berth.slotId);
    return berth.slotId;
  }

  berthOf(boatId: string): BerthState | null {
    return this.berths.get(boatId) ?? null;
  }

  occupiedCount(): number {
    return this.occupancy.size;
  }

  /** Clears stale bookings after a world rebuild. */
  prune(liveBoatIds: Set<string>): number {
    let removed = 0;
    for (const [boatId, berth] of this.berths) {
      if (liveBoatIds.has(boatId)) continue;
      this.berths.delete(boatId);
      if (this.occupancy.get(berth.slotId) === boatId) this.occupancy.delete(berth.slotId);
      removed += 1;
    }
    for (const [slotId, boatId] of this.reservations) {
      if (!liveBoatIds.has(boatId)) this.reservations.delete(slotId);
    }
    return removed;
  }
}

/** Docks a boat may use without blocking someone else's berth. */
export function freeSlotFor(
  slots: DockingSlot[],
  dockId: string,
  boatType: string,
  manager: DockManager,
): DockingSlot | null {
  return (
    slots.find((slot) => slot.dockId === dockId && slot.allowedBoatTypes.includes(boatType) && manager.isFree(slot.id)) ?? null
  );
}

export function berthDistance(position: WorldPoint3, slot: DockingSlot): number {
  return Math.hypot(position.x - slot.position.x, position.z - slot.position.z);
}

export function isBerthClose(position: WorldPoint3, slot: DockingSlot): boolean {
  return berthDistance(position, slot) <= DOCK_ARRIVAL_RADIUS;
}
