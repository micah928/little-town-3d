import { Emitter } from "../../core/events";
import type { ClockEventMap, ClockEventType, ClockEventPayload } from "./clock-events";
import type { ClockSettings } from "../almanac/almanac-types";
import {
  CLOCK_SPEEDS,
  DEFAULT_CLOCK_SETTINGS,
  DEFAULT_START_MINUTE_OF_DAY,
  MINUTES_PER_DAY,
  MINUTES_PER_HOUR,
  clampMinuteOfDay,
  toSimulationTime,
  totalMinutesForWallClock,
  type ClockSpeed,
  type SimulationTime,
} from "./clock-types";

export interface SimulationClockOptions {
  startMinuteOfDay?: number;
  /** Absolute minute since the anchor 00:00; wins over `startMinuteOfDay` when set. */
  startTotalMinutes?: number;
  speed?: ClockSpeed;
  settings?: ClockSettings;
  /** Injectable wall clock, so a test can pin "now". */
  now?: () => number;
}

export interface ClockSnapshot extends SimulationTime {
  speed: number;
  paused: boolean;
  settings: ClockSettings;
}

/**
 * Engine-agnostic simulation clock.
 *
 * Time only moves in whole simulated minutes, so every consumer sees the same
 * integer `minuteOfDay` no matter how the real frames were sliced. In
 * `historical` mode x1 speed means one simulated minute per real second. In
 * `realtime` mode the clock stops counting and reads the wall clock instead,
 * which is what makes 日出/日落 and the almanac read true for the player.
 */
export class SimulationClock {
  private _totalMinutes: number;
  /** Minute of day the clock opened on; a save replay starts here and walks to `totalMinutes`. */
  private readonly _startMinuteOfDay: number;
  private _speed: ClockSpeed;
  private _paused = false;
  private _accumulatorMs = 0;
  private _settings: ClockSettings;
  private readonly now: () => number;
  private readonly events = new Emitter<ClockEventMap>();

  constructor(options: SimulationClockOptions = {}) {
    const start = options.startTotalMinutes;
    this._totalMinutes = Number.isFinite(start)
      ? Math.max(0, Math.floor(start as number))
      : clampMinuteOfDay(options.startMinuteOfDay ?? DEFAULT_START_MINUTE_OF_DAY);
    this._startMinuteOfDay = this._totalMinutes % MINUTES_PER_DAY;
    this._speed = options.speed ?? 1;
    this._settings = options.settings ?? DEFAULT_CLOCK_SETTINGS;
    this.now = options.now ?? (() => Date.now());
  }

  /** Minute of day the clock was created at, so a save can replay to the same total. */
  get startMinuteOfDay(): number {
    return this._startMinuteOfDay;
  }

  get time(): SimulationTime {
    return toSimulationTime(this._totalMinutes);
  }

  get totalMinutes(): number {
    return this._totalMinutes;
  }

  get minuteOfDay(): number {
    return this._totalMinutes % MINUTES_PER_DAY;
  }

  get day(): number {
    return this.time.day;
  }

  get speed(): number {
    return this._speed;
  }

  get paused(): boolean {
    return this._paused;
  }

  get settings(): ClockSettings {
    return this._settings;
  }

  get realtime(): boolean {
    return this._settings.mode === "realtime";
  }

  /** Subscribe; returns the unsubscribe handle. */
  on<K extends ClockEventType>(event: K, fn: (payload: ClockEventMap[K]) => void): () => void {
    this.events.on(event, fn);
    return () => this.events.off(event, fn);
  }

  pause(): void {
    if (this._paused) return;
    this._paused = true;
    this.events.emit("paused", { time: this.time });
  }

  resume(): void {
    if (!this._paused) return;
    this._paused = false;
    // The leftover sub-minute remainder stays: pausing must not eat a half minute
    // the player already waited for. Realtime ignores the accumulator entirely.
    this.events.emit("resumed", { time: this.time });
  }

  setSpeed(speed: ClockSpeed): void {
    if (!CLOCK_SPEEDS.includes(speed)) return;
    if (this._speed === speed) return;
    const previous = this._speed;
    this._speed = speed;
    this.events.emit("speed-changed", { time: this.time, previous, speed });
  }

  /**
   * Swap the clock mode, time zone or almanac anchor. Switching into realtime
   * jumps to the wall clock at once, so the player never sees a stale hour.
   */
  setSettings(next: ClockSettings): void {
    const previous = this._settings;
    this._settings = next;
    this._accumulatorMs = 0;
    this.events.emit("settings-changed", { time: this.time, settings: next });
    if (next.mode === "realtime") this.syncToWallClock();
    else if (previous.mode === "realtime") this.events.emit("clock-tick", { time: this.time });
  }

  /** Pull the absolute minute from the wall clock; returns the signed minutes jumped. */
  syncToWallClock(): number {
    const target = Math.max(0, Math.floor(totalMinutesForWallClock(new Date(this.now()), this._settings)));
    const delta = target - this._totalMinutes;
    if (delta === 0) return 0;
    const previousTotal = this._totalMinutes;
    this._totalMinutes = target;
    this.emitJump(previousTotal);
    return delta;
  }

  /**
   * Feed real elapsed time. Returns how many whole simulated minutes were
   * applied; sub-minute remainder is kept for the next call.
   */
  advanceRealMs(elapsedMs: number): number {
    if (elapsedMs <= 0 || !Number.isFinite(elapsedMs)) return 0;
    // Realtime is a wall-clock follower, not a playable timeline: ordinary pause
    // and speed choices do not apply, and every frame re-aligns both directions.
    if (this.realtime) return this.syncToWallClock();
    if (this._paused) return 0;
    this._accumulatorMs += elapsedMs;
    // At x1 speed one real second is one simulated minute.
    const msPerMinute = 1000 / this._speed;
    let advanced = 0;
    while (this._accumulatorMs >= msPerMinute) {
      this._accumulatorMs -= msPerMinute;
      this.stepMinutes(1);
      advanced++;
    }
    return advanced;
  }

  /** Advance exact whole simulated minutes (tests, fast-forward, seek). */
  stepMinutes(minutes: number): void {
    const count = Math.max(0, Math.floor(minutes));
    for (let i = 0; i < count; i++) this.stepOneMinute();
  }

  /** Jump forwards without emitting per-minute ticks, only the arrival boundary. */
  fastForward(minutes: number): SimulationTime {
    const count = Math.max(0, Math.floor(minutes));
    if (count === 0) return this.time;
    const previousTotal = this._totalMinutes;
    this._totalMinutes += count;
    this.emitJump(previousTotal);
    return this.time;
  }

  snapshot(): ClockSnapshot {
    return { ...this.time, speed: this._speed, paused: this._paused, settings: this._settings };
  }

  private emitJump(previousTotal: number): void {
    const time = this.time;
    this.events.emit("clock-tick", { time });
    this.events.emit("hour-changed", { time });
    const beforeDay = Math.floor(previousTotal / MINUTES_PER_DAY);
    if (Math.floor(time.totalMinutes / MINUTES_PER_DAY) !== beforeDay) {
      this.events.emit("day-changed", { time });
    }
  }

  private stepOneMinute(): void {
    this._totalMinutes += 1;
    const time = this.time;
    this.emitTick(time);
  }

  private emitTick(time: SimulationTime): void {
    this.events.emit("clock-tick", { time } satisfies ClockEventPayload);
    if (time.minuteOfDay % MINUTES_PER_HOUR === 0) this.events.emit("hour-changed", { time });
    if (time.minuteOfDay === 0) this.events.emit("day-changed", { time });
  }
}
