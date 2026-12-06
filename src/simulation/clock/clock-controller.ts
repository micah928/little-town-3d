import { MAX_FRAME_DELTA_MS } from "./clock-types";
import { SimulationClock } from "./simulation-clock";

export interface ClockControllerOptions {
  clock: SimulationClock;
  /** Called once per animation frame that advanced the clock. */
  onFrame?: (advancedMinutes: number) => void;
  /** Injectable for tests. */
  requestFrame?: (callback: (timestamp: number) => void) => number;
  cancelFrame?: (handle: number) => void;
  now?: () => number;
  maxDeltaMs?: number;
}

/**
 * Drives the clock from real time. The clock itself stays pure; this wrapper
 * only owns the animation frame loop, the timestamp bookkeeping and the
 * "tab was hidden for a minute" guard.
 */
export class ClockController {
  private readonly clock: SimulationClock;
  private readonly onFrame: (advancedMinutes: number) => void;
  private readonly requestFrame: (cb: (timestamp: number) => void) => number;
  private readonly cancelFrame: (handle: number) => void;
  private readonly maxDeltaMs: number;
  private handle: number | null = null;
  private lastTimestamp: number | null = null;
  private running = false;

  constructor(options: ClockControllerOptions) {
    this.clock = options.clock;
    this.onFrame = options.onFrame ?? (() => undefined);
    this.requestFrame = options.requestFrame ?? ((cb) => requestAnimationFrame(cb));
    this.cancelFrame = options.cancelFrame ?? ((handle) => cancelAnimationFrame(handle));
    this.maxDeltaMs = options.maxDeltaMs ?? MAX_FRAME_DELTA_MS;
  }

  get isRunning(): boolean {
    return this.running;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTimestamp = null;
    this.handle = this.requestFrame(this.tick);
  }

  stop(): void {
    this.running = false;
    if (this.handle !== null) {
      this.cancelFrame(this.handle);
      this.handle = null;
    }
    this.lastTimestamp = null;
  }

  /** Drop the accumulated timestamp so a returning tab does not jump. */
  resetTimestamp(): void {
    this.lastTimestamp = null;
  }

  private readonly tick = (timestamp: number): void => {
    if (!this.running) return;
    const last = this.lastTimestamp;
    this.lastTimestamp = timestamp;
    if (last !== null) {
      const delta = Math.min(this.maxDeltaMs, Math.max(0, timestamp - last));
      const advanced = this.clock.advanceRealMs(delta);
      if (advanced > 0) this.onFrame(advanced);
    }
    this.handle = this.requestFrame(this.tick);
  };
}
