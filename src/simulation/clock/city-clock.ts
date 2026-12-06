import { MINUTES_PER_DAY, MINUTES_PER_HOUR, HOURS_PER_DAY } from "./clock-types";

/**
 * @deprecated Stage 2 placeholder kept for its original tests. Stage 3 uses
 * {@link SimulationClock}, which steps in whole minutes and emits boundaries.
 */
export class CityClock {
  private _totalMinutes = 0;
  private _day = 0;
  private _speed: number;
  private _paused = false;

  constructor(speed = 1) {
    this._speed = speed;
  }

  advance(realSeconds: number): void {
    if (this._paused) return;
    this._totalMinutes += realSeconds * this._speed;
    this._day = Math.floor(this._totalMinutes / MINUTES_PER_DAY);
  }

  get day(): number {
    return this._day;
  }

  get totalMinutes(): number {
    return this._totalMinutes;
  }

  get minuteOfDay(): number {
    return this._totalMinutes - this._day * MINUTES_PER_DAY;
  }

  get hour(): number {
    return Math.floor(this.minuteOfDay / MINUTES_PER_HOUR) % HOURS_PER_DAY;
  }

  get minute(): number {
    return Math.floor(this.minuteOfDay % MINUTES_PER_HOUR);
  }

  get speed(): number {
    return this._paused ? 0 : this._speed;
  }

  get paused(): boolean {
    return this._paused;
  }

  setSpeed(speed: number): void {
    this._speed = Math.max(0, speed);
  }

  pause(): void {
    this._paused = true;
  }

  resume(): void {
    this._paused = false;
  }

  snapshot() {
    return {
      day: this.day,
      totalMinutes: this.totalMinutes,
      minuteOfDay: this.minuteOfDay,
      hour: this.hour,
      minute: this.minute,
      speed: this.speed,
      paused: this.paused,
    };
  }
}
