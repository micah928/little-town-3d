import {
  DEFAULT_ECOLOGY_THRESHOLDS,
  type EcologyCounters,
  type EcologyEventHost,
  type EcologySignal,
  type EcologySnapshot,
  type EcologyThresholds,
  type EcologyTriggerKind,
} from "./ecology-types";
import { MINUTES_PER_DAY } from "../calendar/calendar-types";

export interface EcologyOptions {
  events: EcologyEventHost;
  /** Busiest public places right now, already sorted or not; the layer picks the max. */
  gatherings: () => readonly { locationId: string; count: number }[];
  /** Restrict the crowd signal to places the town can actually hold an event on. */
  publicSpaces?: ReadonlySet<string>;
  /** Bare and nearly bare shops, read from the economy. */
  shortages: () => { outOfStock: number; lowStock: number };
  /** Definitions to schedule when a trigger fires. */
  definitions?: Partial<Record<EcologyTriggerKind, string>>;
  thresholds?: Partial<EcologyThresholds>;
  /** Minutes of notice before the event starts, per trigger. */
  leadMinutes?: Partial<Record<EcologyTriggerKind, number>>;
  seed?: string;
}

const DEFAULT_DEFINITIONS: Record<EcologyTriggerKind, string> = {
  "crowd-gathering": "street-performance",
  "supply-shortage": "supply-convoy",
};

const DEFAULT_LEAD: Record<EcologyTriggerKind, number> = {
  "crowd-gathering": 30,
  "supply-shortage": 45,
};

const MAX_SIGNALS = 32;

/**
 * The city noticing itself.
 *
 * Every scan reads two measurements that already exist: the busiest public place
 * (from the pedestrian density grid) and the number of shops whose shelves are
 * empty (from the economy). Cross a threshold and the layer asks the event
 * manager for a real event on a real venue — the same manager, registry and
 * lifecycle the calendar uses — then keeps its mouth shut for a cooldown.
 *
 * Nothing here runs on a random timer, invents participants, or creates goods or
 * money; a signal without an accepted schedule is recorded as refused.
 */
export class UrbanEcology {
  private readonly options: EcologyOptions;
  private readonly thresholds: EcologyThresholds;
  private readonly definitions: Record<EcologyTriggerKind, string>;
  private readonly lead: Record<EcologyTriggerKind, number>;
  private readonly signals: EcologySignal[] = [];
  private readonly lastFired = new Map<EcologyTriggerKind, number>();
  private readonly counters: EcologyCounters = {
    scans: 0,
    crowdSignals: 0,
    shortageSignals: 0,
    refused: 0,
    firedToday: 0,
    dayIndex: 1,
  };
  private lastScan = Number.NEGATIVE_INFINITY;
  private signalSerial = 0;

  constructor(options: EcologyOptions) {
    this.options = options;
    this.thresholds = { ...DEFAULT_ECOLOGY_THRESHOLDS, ...options.thresholds };
    this.definitions = { ...DEFAULT_DEFINITIONS, ...options.definitions };
    this.lead = { ...DEFAULT_LEAD, ...options.leadMinutes };
  }

  /** Called once per simulated minute from the engine; it does nothing until a scan is due. */
  tick(atMinute: number): void {
    if (atMinute < this.lastScan + this.thresholds.scanMinutes) return;
    this.lastScan = atMinute;
    this.counters.scans += 1;

    const dayIndex = Math.floor(atMinute / MINUTES_PER_DAY) + 1;
    if (dayIndex !== this.counters.dayIndex) {
      this.counters.dayIndex = dayIndex;
      this.counters.firedToday = 0;
    }

    const events = this.options.events.all();
    const live = events.filter((event) => event.status === "active" || event.status === "peak").length;
    if (live >= this.thresholds.maxLive) return;
    if (this.counters.firedToday >= this.thresholds.dailyLimit) return;

    this.checkCrowd(atMinute, live);
    this.checkShortage(atMinute, live);
  }

  snapshot(): EcologySnapshot {
    return {
      thresholds: { ...this.thresholds },
      counters: { ...this.counters },
      signals: [...this.signals],
      lastFired: {
        "crowd-gathering": this.lastFired.get("crowd-gathering"),
        "supply-shortage": this.lastFired.get("supply-shortage"),
      },
      liveEvents: this.options.events
        .all()
        .filter((event) => event.status === "active" || event.status === "peak").length,
    };
  }

  signalsOf(kind: EcologyTriggerKind): readonly EcologySignal[] {
    return this.signals.filter((signal) => signal.kind === kind);
  }

  private checkCrowd(atMinute: number, live: number): void {
    if (!this.cooled("crowd-gathering", atMinute)) return;
    const publicSpaces = this.options.publicSpaces;
    let best: { locationId: string; count: number } | null = null;
    for (const spot of this.options.gatherings()) {
      if (publicSpaces && !publicSpaces.has(spot.locationId)) continue;
      if (!best || spot.count > best.count) best = spot;
    }
    if (!best || best.count < this.thresholds.crowd) return;
    this.fire("crowd-gathering", atMinute, best.count, `${best.locationId} 同时聚集 ${best.count} 人`, live, best.locationId);
  }

  private checkShortage(atMinute: number, live: number): void {
    if (!this.cooled("supply-shortage", atMinute)) return;
    const shortages = this.options.shortages();
    if (shortages.outOfStock < this.thresholds.shortage) return;
    this.fire("supply-shortage", atMinute, shortages.outOfStock, `${shortages.outOfStock} 家店铺无货可卖`, live);
  }

  private cooled(kind: EcologyTriggerKind, atMinute: number): boolean {
    const last = this.lastFired.get(kind);
    if (last === undefined) return true;
    return atMinute - last >= this.thresholds.cooldownMinutes;
  }

  private fire(
    kind: EcologyTriggerKind,
    atMinute: number,
    metric: number,
    note: string,
    live: number,
    locationId?: string,
  ): void {
    const definitionId = this.definitions[kind];
    const scheduledStart = atMinute + this.lead[kind];
    const result = this.options.events.schedule(definitionId, scheduledStart);
    if (!result.event) {
      this.counters.refused += 1;
      return;
    }
    this.signalSerial += 1;
    const signal: EcologySignal = {
      id: `eco-${this.signalSerial.toString().padStart(4, "0")}`,
      kind,
      atMinute,
      metric,
      threshold: kind === "crowd-gathering" ? this.thresholds.crowd : this.thresholds.shortage,
      ...(locationId === undefined ? {} : { locationId }),
      definitionId,
      eventId: result.event.id,
      scheduledStart,
      note: `${note}（第 ${live + 1} 场活动）`,
    };
    this.signals.push(signal);
    if (this.signals.length > MAX_SIGNALS) this.signals.shift();
    this.lastFired.set(kind, atMinute);
    this.counters.firedToday += 1;
    if (kind === "crowd-gathering") this.counters.crowdSignals += 1;
    else this.counters.shortageSignals += 1;
  }
}
