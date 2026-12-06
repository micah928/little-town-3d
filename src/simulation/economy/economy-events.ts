/** Serializable economic event, the only thing the UI may replay. */
export type EconomyEventType =
  | "business-state"
  | "sale"
  | "purchase-order"
  | "delivery"
  | "production"
  | "stock-out";

export interface EconomyEvent {
  id: string;
  type: EconomyEventType;
  timestamp: number;
  entityId: string;
  payload: Record<string, string | number | boolean>;
}

export class EconomyEventLog {
  private readonly entries: EconomyEvent[] = [];
  private cursor = 0;

  constructor(private readonly capacity = 240) {}

  push(type: EconomyEventType, timestamp: number, entityId: string, payload: EconomyEvent["payload"] = {}): EconomyEvent {
    this.cursor += 1;
    const event: EconomyEvent = {
      id: "evt-" + String(this.cursor).padStart(6, "0"),
      type,
      timestamp,
      entityId,
      payload: { ...payload },
    };
    this.entries.push(event);
    if (this.entries.length > this.capacity) this.entries.shift();
    return event;
  }

  recent(limit = 40): EconomyEvent[] {
    return this.entries.slice(-limit).map((event) => ({ ...event, payload: { ...event.payload } }));
  }

  count(): number {
    return this.cursor;
  }
}
