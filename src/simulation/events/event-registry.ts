import type { CityEventDefinition } from "./event-types";

/** Definitions are data; the manager never grows a switch per festival. */
export class EventRegistry {
  private readonly definitions = new Map<string, CityEventDefinition>();

  constructor(definitions: readonly CityEventDefinition[] = []) {
    for (const definition of definitions) this.define(definition);
  }

  define(definition: CityEventDefinition): void {
    if (this.definitions.has(definition.id)) {
      throw new Error(`event definition already registered: ${definition.id}`);
    }
    if (!(definition.durationMinutes > 0)) {
      throw new Error(`event definition needs a positive duration: ${definition.id}`);
    }
    if (!(definition.venue.capacity > 0)) {
      throw new Error(`event definition needs a positive capacity: ${definition.id}`);
    }
    this.definitions.set(definition.id, {
      ...definition,
      preparationMinutes: Math.max(0, definition.preparationMinutes ?? 0),
      announcementMinutes: Math.max(0, definition.announcementMinutes ?? 0),
    });
  }

  get(id: string): CityEventDefinition | undefined {
    return this.definitions.get(id);
  }

  list(): CityEventDefinition[] {
    return [...this.definitions.values()].sort((a, b) => a.id.localeCompare(b.id));
  }

  get size(): number {
    return this.definitions.size;
  }
}
