import type { TownSimulationSnapshot } from "./simulation-snapshot-types";
import type { SimulationEngine } from "./simulation-engine";

export interface SimulationRunnerOptions {
  requestFrame?: (callback: (timestamp: number) => void) => number;
  cancelFrame?: (handle: number) => void;
  now?: () => number;
  /** Minimum real milliseconds between UI snapshot notifications. */
  snapshotIntervalMs?: number;
}

/**
 * Drives the engine from the browser's animation loop and throttles the
 * snapshots the UI receives, so simulation work never runs inside React state.
 */
export class SimulationRunner {
  private readonly engine: SimulationEngine;
  private readonly requestFrame: (callback: (timestamp: number) => void) => number;
  private readonly cancelFrame: (handle: number) => void;
  private readonly now: () => number;
  private readonly snapshotIntervalMs: number;
  private handle: number | null = null;
  private lastTimestamp: number | null = null;
  private lastSnapshotAt = 0;
  private listeners = new Set<(snapshot: TownSimulationSnapshot) => void>();

  constructor(engine: SimulationEngine, options: SimulationRunnerOptions = {}) {
    this.engine = engine;
    this.requestFrame = options.requestFrame ?? ((cb) => requestAnimationFrame(cb));
    this.cancelFrame = options.cancelFrame ?? ((handle) => cancelAnimationFrame(handle));
    this.now = options.now ?? (() => performance.now());
    this.snapshotIntervalMs = options.snapshotIntervalMs ?? 250;
  }

  get isRunning(): boolean {
    return this.handle !== null;
  }

  start(): void {
    if (this.handle !== null) return;
    this.lastTimestamp = null;
    const loop = (timestamp: number) => {
      this.handle = this.requestFrame(loop);
      const previous = this.lastTimestamp ?? timestamp;
      this.lastTimestamp = timestamp;
      const elapsed = Math.max(0, timestamp - previous);
      if (elapsed > 0) this.engine.advanceRealMs(elapsed);
      this.notifyIfDue();
    };
    this.handle = this.requestFrame(loop);
  }

  stop(): void {
    if (this.handle === null) return;
    this.cancelFrame(this.handle);
    this.handle = null;
    this.lastTimestamp = null;
  }

  /** Called after a manual pause/speed change so the UI refreshes immediately. */
  notify(): void {
    const snapshot = this.engine.snapshot();
    for (const listener of this.listeners) listener(snapshot);
  }

  subscribe(listener: (snapshot: TownSimulationSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.engine.snapshot());
    return () => this.listeners.delete(listener);
  }

  private notifyIfDue(): void {
    const at = this.now();
    if (at - this.lastSnapshotAt < this.snapshotIntervalMs) return;
    this.lastSnapshotAt = at;
    this.notify();
  }
}
