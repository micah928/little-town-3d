/**
 * Stage 8 event layer: what the city plans, prepares and then actually runs.
 *
 * An event is bookkeeping around a real venue and a real time window. It never
 * owns residents, stock or meshes: the manager only decides when the window
 * opens, whether the weather is allowed to move it, and who else wanted the
 * same place at the same minute.
 */

export type CityEventCategory =
  | "festival"
  | "seasonal"
  | "market"
  | "religious"
  | "commercial"
  | "public"
  | "transport"
  | "environmental"
  | "incident";

/** The life an event can live; paused keeps the status it will resume into. */
export type CityEventStatus =
  | "scheduled"
  | "preparing"
  | "announced"
  | "active"
  | "peak"
  | "winding-down"
  | "completed"
  | "archived"
  | "paused"
  | "cancelled"
  | "postponed"
  | "interrupted"
  | "failed";

export const CITY_EVENT_STATUSES: readonly CityEventStatus[] = [
  "scheduled",
  "preparing",
  "announced",
  "active",
  "peak",
  "winding-down",
  "completed",
  "archived",
  "paused",
  "cancelled",
  "postponed",
  "interrupted",
  "failed",
];

/** A status that keeps holding its venue and its minute. */
export const LIVE_EVENT_STATUSES: ReadonlySet<CityEventStatus> = new Set<CityEventStatus>([
  "scheduled",
  "preparing",
  "announced",
  "active",
  "peak",
  "winding-down",
  "paused",
  "postponed",
]);

export type EventVenueKind =
  | "street"
  | "plaza"
  | "bridge"
  | "dock"
  | "temple"
  | "market"
  | "waterway";

export interface EventVenueRequirement {
  kind: EventVenueKind;
  /**
   * Concrete places the event may use. Empty means "any venue of this kind"
   * and the manager resolves it from the city pool at booking time.
   */
  venueIds: readonly string[];
  /** How many people the event is allowed to gather. */
  capacity: number;
}

/** What the sky is allowed to do to a planned window. */
export type EventWeatherPolicy = "ignore" | "postpone" | "cancel" | "indoor-only";

export interface CityEventDefinition {
  id: string;
  category: CityEventCategory;
  name: string;
  description?: string;
  /** Minutes the event itself runs. */
  durationMinutes: number;
  /** How long before the start the city begins setting up. */
  preparationMinutes?: number;
  /** How long before the start the city announces it. */
  announcementMinutes?: number;
  venue: EventVenueRequirement;
  weatherPolicy?: EventWeatherPolicy;
  /** Optional catalogue hint used by later sprints (festival id, stall count…). */
  tags?: readonly string[];
}

export interface CityEvent {
  id: string;
  definitionId: string;
  category: CityEventCategory;
  name: string;
  description?: string;
  scheduledStart: number;
  scheduledEnd: number;
  actualStart?: number;
  actualEnd?: number;
  status: CityEventStatus;
  /** The venue the manager actually granted. */
  venueId: string;
  capacity: number;
  seed: string;
  /** Catalogue hints carried over from the definition (market, lantern…). */
  tags?: readonly string[];
  /** Per-window override; continuation nights must not repeat a long preparation. */
  preparationMinutes?: number;
  /** Per-window override for the announcement lead. */
  announcementMinutes?: number;
  /** Present while postponed, and after the fact, to explain the shift. */
  postponedUntil?: number;
  postponeCount: number;
  /** Status to return to when resumed. */
  resumeStatus?: CityEventStatus;
  reason?: string;
  participants: number;
}

export type EventScheduleRejection =
  | "unknown-definition"
  | "invalid-window"
  | "venue-conflict"
  | "venue-too-small"
  | "concurrency-limit";

export interface EventHistoryEntry {
  eventId: string;
  definitionId: string;
  name: string;
  category: CityEventCategory;
  venueId: string;
  status: "completed" | "cancelled" | "interrupted" | "failed";
  scheduledStart: number;
  scheduledEnd: number;
  actualStart?: number;
  actualEnd?: number;
  participants: number;
  concludedAt: number;
  reason?: string;
}

export interface CityEventView {
  id: string;
  definitionId: string;
  name: string;
  category: CityEventCategory;
  status: CityEventStatus;
  venueId: string;
  start: number;
  end: number;
  capacity: number;
  participants: number;
  postponedUntil?: number;
}

export interface VenueReservation {
  venueId: string;
  eventId: string;
  start: number;
  end: number;
}

export interface CityEventSnapshot {
  total: number;
  liveCount: number;
  activeCount: number;
  counts: Record<CityEventStatus, number>;
  live: CityEventView[];
  next?: CityEventView;
  historyCount: number;
  reservations: VenueReservation[];
  /** Budget the scheduler is allowed to spend on setup at this minute. */
  preparingCount: number;
}

/** What the engine needs from the event layer. */
export interface CityEventSource {
  tick(atMinute: number): void;
  eventSnapshot(atMinute: number): CityEventSnapshot;
  /** Every event the manager holds, so callers can read the live ones. */
  all?(): readonly CityEvent[];
}
