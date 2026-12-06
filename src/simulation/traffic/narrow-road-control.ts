/** One claim token per narrow lane; the holder drives, everyone else waits. */
interface Claim {
  vehicleId: string;
  /** +1 travels the edge forwards, -1 backwards. Same-direction traffic shares the lane. */
  direction: number;
}

export class NarrowRoadControl {
  private readonly claims = new Map<string, Claim>();
  private readonly waiting = new Set<string>();
  private waits = 0;

  claim(edgeId: string, vehicleId: string, direction: number): boolean {
    const holder = this.claims.get(edgeId);
    if (holder && holder.vehicleId !== vehicleId && holder.direction !== direction) {
      this.waits += 1;
      this.waiting.add(vehicleId);
      return false;
    }
    this.claims.set(edgeId, { vehicleId, direction });
    return true;
  }

  release(vehicleId: string): void {
    for (const [edgeId, holder] of this.claims) {
      if (holder.vehicleId === vehicleId) this.claims.delete(edgeId);
    }
  }

  releaseEdge(edgeId: string): void {
    this.claims.delete(edgeId);
  }

  holder(edgeId: string): string | null {
    return this.claims.get(edgeId)?.vehicleId ?? null;
  }

  heldBy(edgeId: string, vehicleId: string): boolean {
    const holder = this.claims.get(edgeId);
    return holder !== undefined && holder.vehicleId !== vehicleId;
  }

  /** True while this vehicle lost the lane to a lower-id vehicle. */
  isWaiting(vehicleId: string): boolean {
    return this.waiting.has(vehicleId);
  }

  get claimCount(): number {
    return this.claims.size;
  }

  get waitCount(): number {
    return this.waits;
  }

  reset(): void {
    this.claims.clear();
    this.waiting.clear();
    this.waits = 0;
  }
}
