import type { CityEvent } from "../events/event-types";

/**
 * The shapes the ecology layer speaks in.
 *
 * Ecology watches the city and, when a real condition appears, asks the event
 * manager to hold something. It never fabricates an event out of a timer: every
 * signal carries the measurement that caused it.
 */
export type EcologyTriggerKind = "crowd-gathering" | "supply-shortage";

export const ECOLOGY_TRIGGER_KINDS: readonly EcologyTriggerKind[] = ["crowd-gathering", "supply-shortage"];

export interface EcologyThresholds {
  /** People standing at one public place before the town gathers there. */
  crowd: number;
  /** Bare shops before a supply convoy is worth sending. */
  shortage: number;
  /** Minutes before the same trigger may fire again. */
  cooldownMinutes: number;
  /** Most events ecology may start in one simulated day. */
  dailyLimit: number;
  /** Give up while this many events are already live. */
  maxLive: number;
  /** How often the city is measured. */
  scanMinutes: number;
}

export const DEFAULT_ECOLOGY_THRESHOLDS: EcologyThresholds = {
  crowd: 45,
  shortage: 4,
  cooldownMinutes: 240,
  dailyLimit: 4,
  maxLive: 2,
  scanMinutes: 5,
};

export interface EcologySignal {
  id: string;
  kind: EcologyTriggerKind;
  atMinute: number;
  /** What was measured, e.g. the crowded street or the number of bare shops. */
  metric: number;
  threshold: number;
  locationId?: string;
  /** The definition the manager was asked to schedule, and the event it produced. */
  definitionId: string;
  eventId?: string;
  scheduledStart: number;
  note: string;
}

export interface EcologyCounters {
  scans: number;
  crowdSignals: number;
  shortageSignals: number;
  refused: number;
  firedToday: number;
  dayIndex: number;
}

export interface EcologySnapshot {
  thresholds: EcologyThresholds;
  counters: EcologyCounters;
  signals: readonly EcologySignal[];
  lastFired: Partial<Record<EcologyTriggerKind, number>>;
  liveEvents: number;
}

/** The one thing ecology needs from the event layer: what is on, and book more. */
export interface EcologyEventHost {
  all(): readonly CityEvent[];
  schedule(
    definitionId: string,
    startMinute: number,
  ): { event?: CityEvent; rejected?: string };
}
