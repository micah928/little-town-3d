import { seededFloat, seededRandom } from "../../core/random";
import { calendarDateAt } from "../calendar/calendar";
import type { Season } from "../calendar/calendar-types";
import {
  CLIMATE_STEP_MINUTES,
  advanceClimate,
  airTemperatureAt,
  initialClimate,
  type ClimateInput,
  type ClimateState,
} from "./climate";
import {
  SEASON_TEMPERATURE,
  SEASON_WEATHER_WEIGHTS,
  WEATHER_LABELS,
  WEATHER_PROFILES,
  WEATHER_TRANSITIONS,
  WEATHER_TYPES,
  type WeatherSnapshot,
  type WeatherState,
  type WeatherType,
} from "./weather-types";

export interface WeatherTimelineOptions {
  seed: string;
  /** Absolute minute the run starts at; defaults to day 1 00:00. */
  startMinute?: number;
  /** Debug override: hold this state forever instead of scheduling. */
  forced?: WeatherType;
}

function weightedPick(entries: { type: WeatherType; weight: number }[], random: () => number): WeatherType {
  const total = entries.reduce((sum, entry) => sum + entry.weight, 0);
  let roll = random() * total;
  for (const entry of entries) {
    roll -= entry.weight;
    if (roll <= 0) return entry.type;
  }
  return entries[entries.length - 1].type;
}

/** Prevailing bearing per season, before the segment's seeded veer. */
const PREVAILING_WIND: Record<Season, number> = {
  spring: 0.6,
  summer: 2.2,
  autumn: 3.6,
  winter: 5.1,
};

function intensityFor(type: WeatherType, random: () => number): number {
  const profile = WEATHER_PROFILES[type];
  if (type === "clear") return 0;
  // Rain and fog get worse towards the middle of their band rather than jumping
  // to full strength on the first minute.
  const base = 0.6 + random() * 0.4;
  return Math.min(1, Math.round(profile.intensity * base * 100) / 100);
}

/**
 * Seeded weather timeline. Segments are generated lazily and each one's
 * randomness depends only on the segment index, so replaying from minute zero
 * always produces the same sequence — a save that stores the clock restores the
 * weather without storing it.
 */
export class WeatherTimeline {
  private readonly seed: string;
  private readonly startMinute: number;
  /** Debug overrides keep their own intervals so changing one never rewrites the past. */
  private readonly forcedRuns: { type: WeatherType; start: number; end: number }[] = [];
  private lastQueryMinute: number;
  private readonly runs: { start: number; end: number; state: WeatherState }[] = [];
  private climateCache: { minute: number; state: ClimateState } | null = null;

  constructor(options: WeatherTimelineOptions) {
    this.seed = options.seed;
    this.startMinute = Math.max(0, Math.floor(options.startMinute ?? 0));
    this.lastQueryMinute = this.startMinute;
    if (options.forced) {
      // A debug pin is in force from before this timeline existed, so the
      // seven-day climate warm-up cannot invent a different sky behind it.
      this.forcedRuns.push({ type: options.forced, start: Number.NEGATIVE_INFINITY, end: Number.POSITIVE_INFINITY });
    }
  }

  /**
   * Pins the sky to one type, or releases it back to the seeded sequence.
   * Releasing continues from the last generated run, so the debug override
   * costs nothing and never rewrites the weather the city already lived.
   */
  force(type: WeatherType | null): void {
    const at = Math.max(this.startMinute, this.lastQueryMinute);
    const active = this.forcedRuns[this.forcedRuns.length - 1];
    if (active && active.end === Number.POSITIVE_INFINITY) active.end = at;
    if (type) this.forcedRuns.push({ type, start: at, end: Number.POSITIVE_INFINITY });
    // The past keeps its recorded sky; only the cached tip is rebuilt.
    this.climateCache = null;
  }

  get forcedType(): WeatherType | undefined {
    const active = this.forcedRuns[this.forcedRuns.length - 1];
    return active && active.end === Number.POSITIVE_INFINITY ? active.type : undefined;
  }

  private forcedAt(minute: number): { type: WeatherType; start: number } | undefined {
    for (let i = this.forcedRuns.length - 1; i >= 0; i -= 1) {
      const run = this.forcedRuns[i];
      if (minute >= run.start && minute < run.end) return run;
    }
    return undefined;
  }

  /** Current state at an absolute minute; the first call walks the timeline forward. */
  stateAt(totalMinutes: number): WeatherState {
    const minute = Math.max(this.startMinute, Math.floor(totalMinutes));
    const raw = this.rawStateAt(minute);
    return { ...raw, temperature: airTemperatureAt(minute, this.climateInputAt(minute)) };
  }

  /** Slow climate layers (snow, ice, wetness) for renderers and the weather card. */
  climateFor(totalMinutes: number): ClimateState {
    return this.climateAt(Math.max(this.startMinute, Math.floor(totalMinutes)));
  }

  private rawStateAt(minute: number): WeatherState {
    this.lastQueryMinute = Math.max(this.lastQueryMinute, minute);
    const forced = this.forcedAt(minute);
    if (forced) {
      const season = calendarDateAt(minute).season;
      return {
        type: forced.type,
        intensity: WEATHER_PROFILES[forced.type].intensity,
        temperature: this.temperatureFor(forced.type, season, 0),
        windStrength: WEATHER_PROFILES[forced.type].windMin,
        windDirection:
          PREVAILING_WIND[season] + seededFloat(`${this.seed}:weather:dir:forced:${forced.type}`, -0.55, 0.55),
        startedAt: Math.max(forced.start, this.startMinute),
      };
    }
    this.ensure(minute);
    return this.find(minute).state;
  }

  private climateInputAt(minute: number): ClimateInput {
    const raw = this.rawStateAt(minute);
    const season = calendarDateAt(minute).season;
    const profile = WEATHER_PROFILES[raw.type];
    const jitter = raw.temperature - (SEASON_TEMPERATURE[season] + profile.temperatureOffset);
    return {
      type: raw.type,
      intensity: raw.intensity,
      offset: profile.temperatureOffset + jitter,
      windStrength: raw.windStrength,
      windDirection: raw.windDirection,
    };
  }

  /**
   * Climate is integrated over the preceding seven days, not from the city's
   * first minute: a realtime jump to 2026 must stay a few hundred cheap steps,
   * while still carrying snow through the 72h retention window.
   */
  private climateAt(minute: number): ClimateState {
    const end = Math.max(this.startMinute, Math.floor(minute));
    if (this.climateCache?.minute === end) return this.climateCache.state;
    const cached = this.climateCache;
    let state: ClimateState;
    let cursor: number;
    if (cached && end >= cached.minute && end - cached.minute <= 1440) {
      state = cached.state;
      cursor = cached.minute;
    } else {
      cursor = end - 7 * 1440;
      state = initialClimate(cursor, this.climateInputAt(cursor));
    }
    while (cursor + CLIMATE_STEP_MINUTES <= end) {
      const next = cursor + CLIMATE_STEP_MINUTES;
      state = advanceClimate(state, cursor, this.climateInputAt(next), CLIMATE_STEP_MINUTES);
      cursor = next;
    }
    if (cursor < end) state = advanceClimate(state, cursor, this.climateInputAt(end), end - cursor);
    this.climateCache = { minute: end, state };
    return state;
  }

  /** Binary search: the last run whose start is at or before the minute. */
  private find(minute: number): { start: number; end: number; state: WeatherState } {
    let low = 0;
    let high = this.runs.length - 1;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if (this.runs[mid].start <= minute) low = mid;
      else high = mid - 1;
    }
    return this.runs[low];
  }

  /** Adds segments until one covers the requested minute. */
  private ensure(minute: number): void {
    if (this.runs.length === 0) {
      this.runs.push(this.firstSegment());
    }
    while (this.runs[this.runs.length - 1].end <= minute) {
      this.runs.push(this.nextSegment(this.runs.length));
    }
  }

  private firstSegment(): { start: number; end: number; state: WeatherState } {
    const season = calendarDateAt(this.startMinute).season;
    const random = seededRandom(`${this.seed}:weather:first:${this.startMinute}`);
    const entries = WEATHER_TYPES.map((type) => ({ type, weight: SEASON_WEATHER_WEIGHTS[season][type] }));
    const type = weightedPick(entries, random);
    return this.segment(0, this.startMinute, type);
  }

  private nextSegment(index: number): { start: number; end: number; state: WeatherState } {
    const previous = this.runs[index - 1];
    const from = previous.state.type;
    const season = calendarDateAt(previous.end).season;
    const random = seededRandom(`${this.seed}:weather:next:${index}`);
    const entries = (Object.keys(WEATHER_TRANSITIONS[from]) as WeatherType[]).map((type) => ({
      type,
      weight: (WEATHER_TRANSITIONS[from][type] ?? 0) * SEASON_WEATHER_WEIGHTS[season][type],
    }));
    const type = weightedPick(entries, random);
    return this.segment(index, previous.end, type);
  }

  private segment(index: number, start: number, type: WeatherType): { start: number; end: number; state: WeatherState } {
    const profile = WEATHER_PROFILES[type];
    const duration = Math.round(
      seededFloat(`${this.seed}:weather:duration:${index}`, profile.minMinutes, profile.maxMinutes),
    );
    const end = start + Math.max(profile.minMinutes, duration);
    const season = calendarDateAt(start).season;
    const jitter = seededFloat(`${this.seed}:weather:temp:${index}`, -1.2, 1.2);
    const state: WeatherState = {
      type,
      intensity: intensityFor(type, seededRandom(`${this.seed}:weather:intensity:${index}`)),
      temperature: this.temperatureFor(type, season, jitter),
      windStrength:
        Math.round(
          seededFloat(`${this.seed}:weather:wind:${index}`, profile.windMin, profile.windMax) * 10,
        ) / 10,
      windDirection:
        PREVAILING_WIND[season] + seededFloat(`${this.seed}:weather:dir:${index}`, -0.75, 0.75),
      startedAt: start,
      expectedEndAt: end,
    };
    return { start, end, state };
  }

  private temperatureFor(type: WeatherType, season: Season, jitter: number): number {
    const base = SEASON_TEMPERATURE[season] + WEATHER_PROFILES[type].temperatureOffset + jitter;
    return Math.round(base * 10) / 10;
  }

  /** Snapshot for the UI; `remainingMinutes` is omitted while a state is forced. */
  snapshotAt(totalMinutes: number): WeatherSnapshot {
    const minute = Math.max(this.startMinute, Math.floor(totalMinutes));
    const state = this.stateAt(minute);
    const climate = this.climateAt(minute);
    return {
      ...state,
      ...climate,
      temperature: climate.airTemperature,
      label: WEATHER_LABELS[state.type],
      season: calendarDateAt(minute).season,
      remainingMinutes: state.expectedEndAt === undefined ? undefined : Math.max(0, state.expectedEndAt - minute),
    };
  }

  /** Segments generated so far; tests use this to check contiguity. */
  segments(): readonly { start: number; end: number; state: WeatherState }[] {
    // A copy: querying a segment's end grows the run list, and iterating the live
    // array would never finish.
    return [...this.runs];
  }
}
