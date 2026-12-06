import { festivalOccurrencesBetween } from "../calendar/calendar";
import { MINUTES_PER_DAY, type FestivalDefinition } from "../calendar/calendar-types";
import { FESTIVALS } from "../calendar/festival-catalog";
import { CityEventManager } from "./event-manager";
import type { CityEvent, CityEventSnapshot, CityEventSource, EventScheduleRejection } from "./event-types";
import { DRAGON_BOAT_PREP_EVENT_ID, DRAGON_BOAT_PREP_LEAD_MINUTES, festivalEventId } from "./festival-events";
import type { MarketStallSystem } from "./stall-system";
import type { WaterEventDirector } from "./water-event-director";

/**
 * Turns calendar dates into booked events.
 *
 * The calendar already knows the dates; nothing here invents them. Each tick the
 * scheduler looks at the observances that are close enough to matter, books the
 * ones the city has not booked yet, and lets the manager walk them through their
 * lifecycle. Booking happens a day before preparation starts so the city has a
 * visible "scheduled" window, and a booking that loses a venue conflict is
 * retried on the next minute rather than silently dropped.
 */

/** How early a festival is booked, before its own preparation window opens. */
const BOOKING_LEAD_MINUTES = MINUTES_PER_DAY;
/** How far ahead the scheduler looks; the longest preparation is three days. */
const HORIZON_MINUTES = 8 * MINUTES_PER_DAY;
/** How far back it looks, so a restored save can pick up a running festival. */
const LOOK_BEHIND_MINUTES = MINUTES_PER_DAY;

export type FestivalPlanState = "calendar" | "booked" | "missed";

export interface FestivalPlanEntry {
  festivalId: string;
  definitionId: string;
  name: string;
  startMinute: number;
  endMinute: number;
  preparationStartMinute: number;
  windowIndex: number;
  windowCount: number;
  state: FestivalPlanState;
  eventId?: string;
  rejection?: EventScheduleRejection;
}

export interface FestivalSchedulerOptions {
  events: CityEventManager;
  /** Defaults to the shipped catalogue; tests may pass a smaller year. */
  festivals?: readonly FestivalDefinition[];
  horizonMinutes?: number;
  /** Temporary stalls follow the events this scheduler advances. */
  stalls?: MarketStallSystem;
  /** River festivals put real boats on the course from here. */
  water?: WaterEventDirector;
  /** Bank approach chosen for street/market festivals; null keeps the booked venue. */
  venueFor?: (festivalId: string) => string | null;
}

export interface FestivalSchedulerStats {
  booked: number;
  rejected: number;
  missed: number;
  retries: number;
}

export class FestivalScheduler implements CityEventSource {
  readonly events: CityEventManager;
  private readonly festivals: readonly FestivalDefinition[];
  private readonly horizonMinutes: number;
  private readonly stalls: MarketStallSystem | null;
  private readonly water: WaterEventDirector | null;
  private readonly venueFor: (festivalId: string) => string | null;
  private readonly booked = new Map<string, string>();
  private readonly failures = new Map<string, EventScheduleRejection>();
  private readonly missed = new Set<string>();
  private readonly retries = new Map<string, number>();
  private rejections = 0;

  constructor(options: FestivalSchedulerOptions) {
    this.events = options.events;
    this.festivals = options.festivals ?? FESTIVALS;
    this.horizonMinutes = Math.max(1, Math.round(options.horizonMinutes ?? HORIZON_MINUTES));
    this.stalls = options.stalls ?? null;
    this.water = options.water ?? null;
    this.venueFor = options.venueFor ?? (() => null);
  }

  /** Everything the manager holds, including events priced in by the ecology layer. */
  all(): readonly CityEvent[] {
    return this.events.all();
  }

  get stats(): FestivalSchedulerStats {
    return {
      booked: this.booked.size,
      rejected: this.rejections,
      missed: this.missed.size,
      retries: [...this.retries.values()].reduce((sum, count) => sum + count, 0),
    };
  }

  /**
   * Book what is due, then advance the manager. Attached to the engine as the
   * event source so fast-forward and real time see the same bookings.
   */
  tick(atMinute: number): void {
    const minute = Math.round(atMinute);
    if (!Number.isFinite(minute)) return;
    this.book(minute);
    this.events.tick(minute);
    this.stalls?.sync(this.events.all());
    this.water?.tick();
  }

  eventSnapshot(atMinute: number): CityEventSnapshot {
    return this.events.eventSnapshot(atMinute);
  }

  /** What the UI may show: recent, running and upcoming observances. */
  plan(atMinute: number): FestivalPlanEntry[] {
    const minute = Math.max(0, Math.round(atMinute));
    const occurrences = festivalOccurrencesBetween(
      this.festivals,
      Math.max(0, minute - LOOK_BEHIND_MINUTES),
      minute + this.horizonMinutes,
    );
    const entries: FestivalPlanEntry[] = [];
    for (const occurrence of occurrences) {
      for (const window of occurrence.windows) {
        const key = occurrenceKey(occurrence.definition.id, window.startMinute);
        const eventId = this.booked.get(key);
        const rejection = this.failures.get(key);
        const state: FestivalPlanState = eventId ? "booked" : this.missed.has(key) ? "missed" : "calendar";
        const entry: FestivalPlanEntry = {
          festivalId: occurrence.definition.id,
          definitionId: festivalEventId(occurrence.definition.id),
          name: occurrence.definition.name,
          startMinute: window.startMinute,
          endMinute: window.endMinute,
          preparationStartMinute: occurrence.preparationStartMinute,
          windowIndex: window.index,
          windowCount: occurrence.windows.length,
          state,
        };
        if (eventId) entry.eventId = eventId;
        if (rejection) entry.rejection = rejection;
        entries.push(entry);
      }
    }
    return entries.sort((a, b) => a.startMinute - b.startMinute);
  }

  /** Zongzi are wrapped on the bank an hour before the first heat. */
  private bookDragonBoatPreparation(raceStartMinute: number, minute: number): void {
    const key = `dragon-boat-prep:${raceStartMinute}`;
    if (this.booked.has(key)) return;
    const start = raceStartMinute - DRAGON_BOAT_PREP_LEAD_MINUTES;
    // One minute of grace covers the tick that discovers the race; after that
    // stop retrying, or a past start would inflate rejection counters forever.
    if (start < 0 || start < minute - 1) return;
    const result = this.events.schedule(DRAGON_BOAT_PREP_EVENT_ID, start, { preparationMinutes: 0 });
    if ("event" in result) {
      this.booked.set(key, result.event.id);
      this.failures.delete(key);
      return;
    }
    this.rejections += 1;
    this.failures.set(key, result.rejected);
    this.retries.set(key, (this.retries.get(key) ?? 0) + 1);
  }

  private book(minute: number): void {
    const occurrences = festivalOccurrencesBetween(
      this.festivals,
      Math.max(0, minute - LOOK_BEHIND_MINUTES),
      minute + this.horizonMinutes,
    );
    for (const occurrence of occurrences) {
      for (const window of occurrence.windows) {
        const key = occurrenceKey(occurrence.definition.id, window.startMinute);
        if (this.booked.has(key)) {
          // The race may already be booked while its preparation was refused;
          // keep retrying the companion window until it succeeds or goes stale.
          if (occurrence.definition.id === "dragon-boat" && window.index === 0) {
            this.bookDragonBoatPreparation(window.startMinute, minute);
          }
          continue;
        }
        if (window.endMinute <= minute) {
          this.missed.add(key);
          continue;
        }
        if (minute < occurrence.preparationStartMinute - BOOKING_LEAD_MINUTES) continue;
        const result = this.events.schedule(
          festivalEventId(occurrence.definition.id),
          window.startMinute,
          // The first night carries the observance's real setup; later nights
          // are continuations and must not keep five preparations alive at once.
          window.index === 0 ? undefined : { preparationMinutes: 0 },
        );
        if ("event" in result) {
          const bankRoad = this.venueFor(occurrence.definition.id);
          if (bankRoad) this.events.reassignVenue(result.event.id, bankRoad);
          this.booked.set(key, result.event.id);
          this.failures.delete(key);
          if (occurrence.definition.id === "dragon-boat" && window.index === 0) {
            this.bookDragonBoatPreparation(window.startMinute, minute);
          }
          continue;
        }
        this.rejections += 1;
        this.failures.set(key, result.rejected);
        this.retries.set(key, (this.retries.get(key) ?? 0) + 1);
      }
    }
  }
}

function occurrenceKey(festivalId: string, startMinute: number): string {
  return `${festivalId}:${startMinute}`;
}
