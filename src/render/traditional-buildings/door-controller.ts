export type DoorAction = "open" | "close";
export type DoorSource = "click" | "npc" | "auto";

export interface DoorRequest {
  buildingId: string;
  action: DoorAction;
  source?: DoorSource;
}

export interface DoorPose {
  buildingId: string;
  angle: number;
  phase: "opening" | "open" | "closing" | "closed";
}

export interface DoorControllerOptions {
  openSeconds?: number;
  holdSeconds?: number;
  closeSeconds?: number;
  maxAngle?: number;
  onOpen?: (buildingId: string, source: DoorSource, atMs: number) => void;
  onClose?: (buildingId: string, source: DoorSource, atMs: number) => void;
}

export const DOOR_OPEN_SECONDS = 0.45;
export const DOOR_HOLD_SECONDS = 1.1;
export const DOOR_CLOSE_SECONDS = 0.45;
export const DOOR_MAX_ANGLE = 1.35;

type Phase = DoorPose["phase"];

interface DoorState {
  phase: Exclude<Phase, "closed">;
  angle: number;
  startedAt: number;
  holdUntil: number;
  closeFromAngle: number;
  closeStartedAt: number;
  source: DoorSource;
  closeSent: boolean;
}

function ease(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

/**
 * Independent swinging doors. It never touches Three.js: the renderer asks
 * for poses each frame and writes the instance matrices itself.
 */
export class DoorController {
  private readonly known: Set<string>;
  private readonly openMs: number;
  private readonly holdMs: number;
  private readonly closeMs: number;
  private readonly maxAngle: number;
  private readonly onOpen?: DoorControllerOptions["onOpen"];
  private readonly onClose?: DoorControllerOptions["onClose"];
  private readonly states = new Map<string, DoorState>();
  private disposed = false;

  constructor(buildingIds: Iterable<string>, options: DoorControllerOptions = {}) {
    this.known = new Set(buildingIds);
    this.openMs = (options.openSeconds ?? DOOR_OPEN_SECONDS) * 1000;
    this.holdMs = (options.holdSeconds ?? DOOR_HOLD_SECONDS) * 1000;
    this.closeMs = (options.closeSeconds ?? DOOR_CLOSE_SECONDS) * 1000;
    this.maxAngle = options.maxAngle ?? DOOR_MAX_ANGLE;
    this.onOpen = options.onOpen;
    this.onClose = options.onClose;
  }

  /** Returns false when the building has no swinging leaf or the request is a no-op. */
  request(request: DoorRequest, nowMs = performance.now()): boolean {
    if (this.disposed || !this.known.has(request.buildingId)) return false;
    const source = request.source ?? "click";
    const current = this.states.get(request.buildingId);
    if (request.action === "close") {
      if (!current || current.phase === "closing") return false;
      this.beginClose(request.buildingId, current, nowMs, source);
      return true;
    }
    if (current?.phase === "open") {
      current.holdUntil = Math.max(current.holdUntil, nowMs + this.holdMs);
      current.source = source;
      return true;
    }
    if (current?.phase === "opening") {
      current.holdUntil = Math.max(current.holdUntil, nowMs + this.holdMs);
      return true;
    }
    const fromAngle = current?.phase === "closing" ? current.angle : 0;
    const startedAt = nowMs - (fromAngle / this.maxAngle) * this.openMs;
    this.states.set(request.buildingId, {
      phase: "opening",
      angle: fromAngle,
      startedAt,
      holdUntil: nowMs + this.holdMs,
      closeFromAngle: fromAngle,
      closeStartedAt: 0,
      source,
      closeSent: false,
    });
    this.onOpen?.(request.buildingId, source, nowMs);
    return true;
  }

  update(nowMs: number): DoorPose[] {
    if (this.disposed) return [];
    const updates: DoorPose[] = [];
    for (const [buildingId, state] of this.states) {
      if (state.phase === "opening") {
        const progress = this.openMs <= 0 ? 1 : (nowMs - state.startedAt) / this.openMs;
        if (progress >= 1) {
          state.phase = "open";
          state.angle = this.maxAngle;
          state.holdUntil = nowMs + this.holdMs;
        } else {
          state.angle = this.maxAngle * ease(progress);
        }
      } else if (state.phase === "open") {
        state.angle = this.maxAngle;
        if (nowMs >= state.holdUntil) this.beginClose(buildingId, state, nowMs, "auto");
      } else {
        const progress = this.closeMs <= 0 ? 1 : (nowMs - state.closeStartedAt) / this.closeMs;
        if (progress >= 1) {
          this.states.delete(buildingId);
          updates.push({ buildingId, angle: 0, phase: "closed" });
          continue;
        }
        state.angle = state.closeFromAngle * (1 - ease(progress));
      }
      updates.push({ buildingId, angle: state.angle, phase: state.phase });
    }
    return updates;
  }

  /** Poses for doors that are currently moving or held open. */
  poses(): DoorPose[] {
    return [...this.states.entries()].map(([buildingId, state]) => ({
      buildingId,
      angle: state.angle,
      phase: state.phase,
    }));
  }

  activeCount(): number {
    return this.states.size;
  }

  has(buildingId: string): boolean {
    return this.states.has(buildingId);
  }

  dispose(): void {
    this.disposed = true;
    this.states.clear();
  }

  private beginClose(buildingId: string, state: DoorState, nowMs: number, source: DoorSource): void {
    state.phase = "closing";
    state.closeFromAngle = state.angle;
    state.closeStartedAt = nowMs;
    state.source = source;
    if (!state.closeSent) {
      state.closeSent = true;
      this.onClose?.(buildingId, source, nowMs);
    }
  }
}
