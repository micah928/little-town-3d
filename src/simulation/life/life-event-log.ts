export type LifeEventKind = "door-open" | "door-close" | "visit-enter" | "visit-leave" | "market-browse";

export interface LifeEvent {
  id: string;
  kind: LifeEventKind;
  atMinute: number;
  residentId?: string;
  buildingId?: string;
  locationId?: string;
  label: string;
}

export interface LifeEventInput {
  kind: LifeEventKind;
  atMinute: number;
  residentId?: string;
  buildingId?: string;
  locationId?: string;
  label: string;
}

const MAX_EVENTS = 80;

/** A bounded, JSON-safe ring of the latest visible city events. */
export class LifeEventLog {
  private seq = 0;
  private readonly events: LifeEvent[] = [];

  push(input: LifeEventInput): LifeEvent {
    const event: LifeEvent = { id: `life-${++this.seq}`, ...input };
    this.events.push(event);
    if (this.events.length > MAX_EVENTS) this.events.shift();
    return event;
  }

  /** Newest first, capped at 12 by default. */
  recent(limit = 12): LifeEvent[] {
    if (limit <= 0) return [];
    return this.events.slice(-limit).reverse();
  }

  size(): number {
    return this.events.length;
  }

  clear(): void {
    this.events.length = 0;
    this.seq = 0;
  }
}
