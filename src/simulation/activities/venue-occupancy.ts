import { seededInt } from "../../core/random";

/**
 * Who is inside which venue right now. It exists so a thousand people do not all
 * queue outside the same teahouse: a block is only granted to a venue with a
 * free seat, and the reservation is released when the resident's block changes.
 *
 * Reservations are made when the trip is planned, not when the door is crossed,
 * so a seat can be held for the few minutes the walk takes. That is deliberate:
 * without it two neighbours would reserve the last table on the same frame.
 */
export class VenueOccupancy {
  private readonly capacity: Map<string, number>;
  private readonly occupants = new Map<string, Set<string>>();
  private readonly venueByResident = new Map<string, string>();

  constructor(capacity: Map<string, number>) {
    this.capacity = capacity;
  }

  capacityOf(venueId: string): number {
    return this.capacity.get(venueId) ?? 0;
  }

  seated(venueId: string): number {
    return this.occupants.get(venueId)?.size ?? 0;
  }

  remaining(venueId: string): number {
    return Math.max(0, this.capacityOf(venueId) - this.seated(venueId));
  }

  venueOf(residentId: string): string | undefined {
    return this.venueByResident.get(residentId);
  }

  occupy(venueId: string, residentId: string): boolean {
    if (this.remaining(venueId) <= 0) return false;
    const current = this.venueByResident.get(residentId);
    if (current === venueId) return true;
    if (current) this.release(residentId);
    let seats = this.occupants.get(venueId);
    if (!seats) {
      seats = new Set();
      this.occupants.set(venueId, seats);
    }
    seats.add(residentId);
    this.venueByResident.set(residentId, venueId);
    return true;
  }

  release(residentId: string): void {
    const venueId = this.venueByResident.get(residentId);
    if (!venueId) return;
    this.venueByResident.delete(residentId);
    const seats = this.occupants.get(venueId);
    seats?.delete(residentId);
  }

  /**
   * Pick a venue among plausibly equivalent ones (the same kind of shop). The
   * starting point is a stable hash of the resident and block, so neighbours walk
   * to different tables, and the same pair always lands in the same place.
   */
  pick(candidates: readonly string[], seedKey: string): string | null {
    if (candidates.length === 0) return null;
    const offset = seededInt(seedKey, 0, candidates.length - 1);
    for (let step = 0; step < candidates.length; step++) {
      const venueId = candidates[(offset + step) % candidates.length];
      if (this.remaining(venueId) > 0) return venueId;
    }
    return null;
  }

  totalCapacity(): number {
    let total = 0;
    for (const seats of this.capacity.values()) total += seats;
    return total;
  }

  totalSeated(): number {
    let total = 0;
    for (const seats of this.occupants.values()) total += seats.size;
    return total;
  }

  clear(): void {
    this.occupants.clear();
    this.venueByResident.clear();
  }
}
