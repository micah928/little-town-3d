import type { Bridge } from "../../world/types/historical";
import type { BridgeClearanceConfig } from "./bridge-clearance";

interface Reservation {
  boatId: string;
  expiresAt: number;
}

/**
 * One boat under a bridge at a time. Reservations expire on simulated minutes,
 * so a stalled boat cannot lock the arch forever.
 */
export class BoatBridgeScheduler {
  private readonly reservations = new Map<string, Reservation>();

  constructor(private readonly defaultHoldMinutes = 4) {}

  canEnter(bridgeId: string, boatId: string, minute: number): boolean {
    const current = this.reservations.get(bridgeId);
    if (!current) return true;
    if (current.boatId === boatId) return true;
    return minute >= current.expiresAt;
  }

  enter(bridgeId: string, boatId: string, minute: number, holdMinutes = this.defaultHoldMinutes): void {
    this.reservations.set(bridgeId, { boatId, expiresAt: minute + holdMinutes });
  }

  release(bridgeId: string, boatId: string): void {
    const current = this.reservations.get(bridgeId);
    if (current && current.boatId === boatId) this.reservations.delete(bridgeId);
  }

  holder(bridgeId: string): string | null {
    return this.reservations.get(bridgeId)?.boatId ?? null;
  }

  /** Clears reservations whose boat vanished (rebuild, disposal). */
  prune(liveBoatIds: Set<string>): number {
    let removed = 0;
    for (const [bridgeId, reservation] of this.reservations) {
      if (!liveBoatIds.has(reservation.boatId)) {
        this.reservations.delete(bridgeId);
        removed += 1;
      }
    }
    return removed;
  }

  get activeCount(): number {
    return this.reservations.size;
  }
}

export interface BridgeCrossingPlan {
  bridge: Bridge;
  clearance: BridgeClearanceConfig;
  /** Simulated minute the boat may enter the arch. */
  enterAt: number;
  holdMinutes: number;
}
