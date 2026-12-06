export interface Ticket {
  nodeId: string;
  vehicleId: string;
  expiresAt: number;
}

/** Minutes of exclusive use granted at a junction. */
const TICKET_MINUTES = 1.5;

export class IntersectionReservation {
  private readonly tickets = new Map<string, Ticket>();

  reserve(nodeId: string, vehicleId: string, minute: number): boolean {
    this.prune(minute);
    const ticket = this.tickets.get(nodeId);
    if (ticket && ticket.vehicleId !== vehicleId && ticket.expiresAt > minute) return false;
    this.tickets.set(nodeId, { nodeId, vehicleId, expiresAt: minute + TICKET_MINUTES });
    return true;
  }

  holder(nodeId: string): string | null {
    return this.tickets.get(nodeId)?.vehicleId ?? null;
  }

  release(vehicleId: string): void {
    for (const [nodeId, ticket] of this.tickets) {
      if (ticket.vehicleId === vehicleId) this.tickets.delete(nodeId);
    }
  }

  prune(minute: number): void {
    for (const [nodeId, ticket] of this.tickets) {
      if (ticket.expiresAt <= minute) this.tickets.delete(nodeId);
    }
  }

  get size(): number {
    return this.tickets.size;
  }

  reset(): void {
    this.tickets.clear();
  }
}
