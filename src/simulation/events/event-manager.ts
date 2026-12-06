import { weatherEffects } from "../weather/weather-effects";
import { RIVER_ICE_CLOSED_COVERAGE } from "./river-operations";
import type { WeatherSnapshot } from "../weather/weather-types";
import { EventRegistry } from "./event-registry";
import {
  CITY_EVENT_STATUSES,
  LIVE_EVENT_STATUSES,
  type CityEvent,
  type CityEventSnapshot,
  type CityEventSource,
  type CityEventStatus,
  type CityEventView,
  type EventHistoryEntry,
  type EventScheduleRejection,
  type EventVenueKind,
  type EventWeatherPolicy,
} from "./event-types";

/** A finished festival still answers questions for the rest of its day. */
const ARCHIVE_DELAY_MINUTES = 240;
const POSTPONE_MINUTES = 120;
const MAX_POSTPONES = 2;
/** Below this outdoor appeal the manager treats the weather as hostile. */
const OUTDOOR_LIMIT = 0.5;
/** Share of the window that counts as the crowd peak, then the wind-down. */
const PEAK_SHARE = 0.6;
const WIND_DOWN_SHARE = 0.8;

export interface EventManagerOptions {
  seed: string;
  registry?: EventRegistry;
  /** Read-only sky lookup; the manager must not own a second weather model. */
  weather?: (atMinute: number) => WeatherSnapshot | null;
  /** Physical limit of a venue; the manager takes the smaller of the two. */
  venueCapacity?: (venueId: string) => number | undefined;
  /** City-owned places per kind, used when a definition names no venue. */
  venuesByKind?: (kind: EventVenueKind) => readonly string[];
  /** People physically present at an event right now, measured by the crowd layer. */
  attendance?: (eventId: string) => number;
}

export type EventScheduleResult =
  | { event: CityEvent }
  | { rejected: EventScheduleRejection; detail?: string };

/** A window may shorten its lead-in without inventing a second definition. */
export interface EventScheduleOptions {
  preparationMinutes?: number;
  announcementMinutes?: number;
}

const TERMINAL: ReadonlySet<CityEventStatus> = new Set<CityEventStatus>([
  "completed",
  "archived",
  "cancelled",
  "interrupted",
  "failed",
]);

/**
 * Plans event windows, walks them through their lifecycle, and keeps the venue
 * ledger. Lifecycle work happens once per simulated minute at most, so the
 * engine can call tick() on every advance without paying per frame.
 */
export class CityEventManager implements CityEventSource {
  readonly registry: EventRegistry;
  private readonly seed: string;
  private readonly weather: (atMinute: number) => WeatherSnapshot | null;
  private readonly venueCapacity: (venueId: string) => number | undefined;
  private readonly venuesByKind: (kind: EventVenueKind) => readonly string[];
  private readonly attendance: (eventId: string) => number;
  private readonly events = new Map<string, CityEvent>();
  private readonly history: EventHistoryEntry[] = [];
  private readonly concluded = new Set<string>();
  private sequence = 0;
  private lastTick = Number.NEGATIVE_INFINITY;

  constructor(options: EventManagerOptions) {
    this.seed = options.seed;
    this.registry = options.registry ?? new EventRegistry();
    this.weather = options.weather ?? (() => null);
    this.venueCapacity = options.venueCapacity ?? (() => undefined);
    this.venuesByKind = options.venuesByKind ?? (() => []);
    this.attendance = options.attendance ?? (() => 0);
  }

  /**
   * Book a window. The first venue that is both free and large enough wins;
   * nothing else is allowed to silently overlap it.
   */
  schedule(
    definitionId: string,
    startMinute: number,
    options: EventScheduleOptions = {},
  ): EventScheduleResult {
    const definition = this.registry.get(definitionId);
    if (!definition) return { rejected: "unknown-definition", detail: definitionId };
    const start = Math.round(startMinute);
    if (!Number.isFinite(start) || start < 0) return { rejected: "invalid-window" };
    const end = start + definition.durationMinutes;
    const pool =
      definition.venue.venueIds.length > 0
        ? definition.venue.venueIds
        : this.venuesByKind(definition.venue.kind);
    const free = pool.filter((venueId) => this.isFree(venueId, start, end));
    if (free.length === 0) return { rejected: "venue-conflict" };
    const bigEnough = free.filter((venueId) => {
      const limit = this.venueCapacity(venueId);
      return limit === undefined || limit >= definition.venue.capacity;
    });
    if (bigEnough.length === 0) return { rejected: "venue-too-small" };

    const venueId = bigEnough[0];
    const limit = this.venueCapacity(venueId);
    const event: CityEvent = {
      id: `evt-${String(this.sequence).padStart(4, "0")}`,
      definitionId: definition.id,
      category: definition.category,
      name: definition.name,
      description: definition.description,
      scheduledStart: start,
      scheduledEnd: end,
      status: "scheduled",
      venueId,
      capacity: Math.min(definition.venue.capacity, limit ?? definition.venue.capacity),
      seed: `${this.seed}:event:${this.sequence}`,
      tags: definition.tags ? [...definition.tags] : undefined,
      preparationMinutes: options.preparationMinutes,
      announcementMinutes: options.announcementMinutes,
      postponeCount: 0,
      participants: 0,
    };
    this.sequence += 1;
    this.events.set(event.id, event);
    return { event };
  }

  /**
   * Move an already-booked window to the bank approach chosen by the festival
   * area planner. Capacity and the event id stay untouched; a smaller venue or
   * an overlapping live event rejects the move and leaves the old venue intact.
   */
  reassignVenue(eventId: string, venueId: string): boolean {
    const event = this.events.get(eventId);
    if (!event) return false;
    if (event.venueId === venueId) return true;
    const limit = this.venueCapacity(venueId);
    if (limit !== undefined && limit < event.capacity) return false;
    for (const other of this.events.values()) {
      if (other.id === eventId || other.venueId !== venueId) continue;
      if (!LIVE_EVENT_STATUSES.has(other.status)) continue;
      if (other.scheduledStart < event.scheduledEnd && event.scheduledStart < other.scheduledEnd) return false;
    }
    event.venueId = venueId;
    return true;
  }

  /** Advance every open window to where the minute says it should be. */
  tick(atMinute: number): void {
    const minute = Math.round(atMinute);
    if (!Number.isFinite(minute)) return;
    this.lastTick = minute;
    for (const event of [...this.events.values()].sort((a, b) => a.id.localeCompare(b.id))) {
      this.advance(event, minute);
    }
  }

  pause(eventId: string): boolean {
    const event = this.events.get(eventId);
    if (!event) return false;
    if (!["preparing", "announced", "active", "peak", "winding-down"].includes(event.status)) return false;
    event.resumeStatus = event.status;
    event.status = "paused";
    return true;
  }

  resume(eventId: string): boolean {
    const event = this.events.get(eventId);
    if (!event || event.status !== "paused") return false;
    event.status = event.resumeStatus ?? "announced";
    event.resumeStatus = undefined;
    return true;
  }

  /** Stop a window that has not concluded; the venue frees at once. */
  cancel(eventId: string, reason = "cancelled by hand"): boolean {
    const event = this.events.get(eventId);
    if (!event || TERMINAL.has(event.status)) return false;
    event.status = "cancelled";
    event.reason = reason;
    event.actualEnd = event.actualEnd ?? this.lastTick;
    this.conclude(event, "cancelled", this.lastTick);
    return true;
  }

  /** Close a running window early; history keeps the planned end. */
  endEarly(eventId: string, atMinute = this.lastTick): boolean {
    const event = this.events.get(eventId);
    if (!event || TERMINAL.has(event.status)) return false;
    if (event.status === "scheduled" || event.status === "preparing") {
      return this.cancel(eventId, "ended before it started");
    }
    event.status = "completed";
    event.actualEnd = Number.isFinite(atMinute) ? Math.round(atMinute) : event.scheduledEnd;
    this.conclude(event, "completed", event.actualEnd);
    return true;
  }

  /** Debug entry point: open the doors now instead of waiting for the clock. */
  forceStart(eventId: string, atMinute = this.lastTick): boolean {
    const event = this.events.get(eventId);
    if (!event || TERMINAL.has(event.status)) return false;
    if (!["scheduled", "preparing", "announced", "postponed"].includes(event.status)) return false;
    const minute = Number.isFinite(atMinute) ? Math.round(atMinute) : event.scheduledStart;
    event.actualStart = minute;
    event.status = "active";
    return true;
  }

  interrupt(eventId: string, reason: string): boolean {
    const event = this.events.get(eventId);
    if (!event || TERMINAL.has(event.status)) return false;
    event.status = "interrupted";
    event.reason = reason;
    event.actualEnd = this.lastTick;
    this.conclude(event, "interrupted", this.lastTick);
    return true;
  }

  get(eventId: string): CityEvent | undefined {
    return this.events.get(eventId);
  }

  all(): CityEvent[] {
    return [...this.events.values()].sort((a, b) => a.id.localeCompare(b.id));
  }

  /** Windows still holding a venue at this minute. */
  liveAt(atMinute: number): CityEvent[] {
    return this.all().filter(
      (event) => LIVE_EVENT_STATUSES.has(event.status) && event.scheduledEnd > atMinute,
    );
  }

  historyEntries(): EventHistoryEntry[] {
    return [...this.history];
  }

  eventSnapshot(atMinute: number): CityEventSnapshot {
    const counts = Object.fromEntries(CITY_EVENT_STATUSES.map((status) => [status, 0])) as Record<
      CityEventStatus,
      number
    >;
    const live: CityEventView[] = [];
    for (const event of this.all()) {
      counts[event.status] += 1;
      if (!LIVE_EVENT_STATUSES.has(event.status)) continue;
      live.push(toView(event, this.attendance));
    }
    live.sort((a, b) => a.start - b.start || a.id.localeCompare(b.id));
    const next = live.find((event) => event.start >= atMinute);
    return {
      total: this.events.size,
      liveCount: live.length,
      activeCount: live.filter((event) => ["active", "peak", "winding-down"].includes(event.status)).length,
      counts,
      live,
      next,
      historyCount: this.history.length,
      reservations: this.all()
        .filter((event) => LIVE_EVENT_STATUSES.has(event.status))
        .map((event) => ({
          venueId: event.venueId,
          eventId: event.id,
          start: event.scheduledStart,
          end: event.scheduledEnd,
        }))
        .sort((a, b) => a.start - b.start || a.venueId.localeCompare(b.venueId)),
      preparingCount: counts.preparing,
    };
  }

  private isFree(venueId: string, start: number, end: number): boolean {
    for (const other of this.events.values()) {
      if (other.venueId !== venueId) continue;
      if (!LIVE_EVENT_STATUSES.has(other.status)) continue;
      if (other.scheduledStart < end && start < other.scheduledEnd) return false;
    }
    return true;
  }

  private advance(event: CityEvent, minute: number): void {
    const definition = this.registry.get(event.definitionId);
    const prep = event.preparationMinutes ?? definition?.preparationMinutes ?? 0;
    const announce = event.announcementMinutes ?? definition?.announcementMinutes ?? 0;

    if (event.status === "archived" || event.status === "cancelled" || event.status === "interrupted" || event.status === "failed") {
      return;
    }
    if (event.status === "completed") {
      if (minute >= event.scheduledEnd + ARCHIVE_DELAY_MINUTES) event.status = "archived";
      return;
    }
    if (event.status === "paused") return;

    if (minute >= event.scheduledEnd) {
      event.status = "completed";
      event.actualEnd = event.actualEnd ?? event.scheduledEnd;
      event.actualStart = event.actualStart ?? event.scheduledStart;
      this.conclude(event, "completed", event.actualEnd);
      return;
    }

    if (event.status === "scheduled" && minute >= event.scheduledStart - Math.max(prep, announce)) {
      event.status = prep >= announce ? "preparing" : "announced";
    }
    if (event.status === "preparing" && minute >= event.scheduledStart - announce) {
      event.status = "announced";
    }
    if (event.status === "postponed" && minute >= event.scheduledStart) {
      // A postponed window was already announced; test it when it opens, not
      // immediately again inside the original announcement lead.
      if (!this.gateOnWeather(event, minute)) return;
    }
    if ((event.status === "announced" || event.status === "preparing") && minute >= event.scheduledStart) {
      if (!this.gateOnWeather(event, minute)) return;
    }
    if (event.status === "active") {
      const elapsed = minute - (event.actualStart ?? event.scheduledStart);
      const span = event.scheduledEnd - (event.actualStart ?? event.scheduledStart);
      if (span > 0 && elapsed >= span * PEAK_SHARE) event.status = "peak";
    }
    if (event.status === "peak") {
      const elapsed = minute - (event.actualStart ?? event.scheduledStart);
      const span = event.scheduledEnd - (event.actualStart ?? event.scheduledStart);
      if (span > 0 && elapsed >= span * WIND_DOWN_SHARE) event.status = "winding-down";
    }
  }

  /**
   * Decide whether the sky stops the opening. Returns true when the event may
   * run this minute; postpones, cancels or caps capacity otherwise.
   */
  private gateOnWeather(event: CityEvent, minute: number): boolean {
    const definition = this.registry.get(event.definitionId);
    const policy: EventWeatherPolicy = definition?.weatherPolicy ?? "ignore";
    const state = this.weather(minute);
    const frozenWater =
      definition?.tags?.includes("water-race") === true &&
      (state?.iceCoverage ?? 0) > RIVER_ICE_CLOSED_COVERAGE;
    if (policy === "ignore" && !frozenWater) {
      event.status = "active";
      event.actualStart = event.actualStart ?? minute;
      return true;
    }
    const effects = weatherEffects(state ?? null);
    const hostile = frozenWater || !state || effects.outdoorAppeal < OUTDOOR_LIMIT;
    if (!hostile) {
      event.status = "active";
      event.actualStart = event.actualStart ?? minute;
      return true;
    }
    if (policy === "cancel") {
      event.status = "cancelled";
      event.reason = frozenWater ? "河冰封航" : `${state?.label ?? "天气"}取消`;
      event.actualEnd = minute;
      this.conclude(event, "cancelled", minute);
      return false;
    }
    if (policy === "indoor-only") {
      // Run, but only the sheltered half of the crowd fits.
      event.capacity = Math.max(1, Math.floor(definition?.venue.capacity ? definition.venue.capacity / 2 : event.capacity / 2));
      event.reason = "雨天只开室内";
      event.status = "active";
      event.actualStart = event.actualStart ?? minute;
      return true;
    }
    if (event.postponeCount >= MAX_POSTPONES) {
      event.status = "cancelled";
      event.reason = frozenWater ? "河冰封航，竞渡取消" : "连续下雨，活动取消";
      event.actualEnd = minute;
      this.conclude(event, "cancelled", minute);
      return false;
    }
    this.postpone(event, minute, frozenWater ? "河冰封航" : undefined);
    return false;
  }

  private postpone(event: CityEvent, minute: number, reason?: string): void {
    event.postponeCount += 1;
    event.scheduledStart += POSTPONE_MINUTES;
    event.scheduledEnd += POSTPONE_MINUTES;
    event.postponedUntil = event.scheduledStart;
    event.status = "postponed";
    event.actualStart = undefined;
    event.reason = reason ?? `${this.weather(minute)?.label ?? "天气"}推迟 ${POSTPONE_MINUTES} 分钟`;
  }

  private conclude(
    event: CityEvent,
    status: EventHistoryEntry["status"],
    atMinute: number,
  ): void {
    if (this.concluded.has(event.id)) return;
    this.concluded.add(event.id);
    this.history.push({
      eventId: event.id,
      definitionId: event.definitionId,
      name: event.name,
      category: event.category,
      venueId: event.venueId,
      status,
      scheduledStart: event.scheduledStart,
      scheduledEnd: event.scheduledEnd,
      actualStart: event.actualStart,
      actualEnd: event.actualEnd,
      participants: Math.max(event.participants, this.attendance(event.id)),
      concludedAt: Number.isFinite(atMinute) ? Math.round(atMinute) : event.scheduledEnd,
      reason: event.reason,
    });
  }
}

function toView(event: CityEvent, attendance: (eventId: string) => number): CityEventView {
  return {
    id: event.id,
    definitionId: event.definitionId,
    name: event.name,
    category: event.category,
    status: event.status,
    venueId: event.venueId,
    start: event.scheduledStart,
    end: event.scheduledEnd,
    capacity: event.capacity,
    participants: Math.max(event.participants, attendance(event.id)),
    postponedUntil: event.postponedUntil,
  };
}
