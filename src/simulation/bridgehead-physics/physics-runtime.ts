/**
 * One Rapier world for the whole test stand, plus the fixed-step accumulator that
 * decouples physics from the render frame rate.
 *
 * Rules encoded here, not in the caller:
 * - step is exactly 1/60 s; a frame may run at most 5 catch-up sub-steps;
 * - a long frame (tab restored from background) is clamped, never replayed;
 * - nothing is stepped while paused, so the step counter cannot drift.
 */

/**
 * Rapier ships as ~4.3 MB of base64-encoded wasm inside the compat build, so it
 * is loaded on demand: the town can boot without physics assets on the critical
 * path. Everything below uses `rapier()` after `initRapier()` has resolved.
 */
type RapierNamespace = typeof import("@dimforge/rapier3d-compat")["default"];

let rapierModule: RapierNamespace | null = null;

export function rapier(): RapierNamespace {
  if (!rapierModule) throw new Error("rapier: initRapier() has not resolved yet");
  return rapierModule;
}
import type { ImpulseJoint, RigidBody, World } from "@dimforge/rapier3d-compat";
import { BRIDGEHEAD_PHYSICS } from "./bridgehead-config";

let initPromise: Promise<void> | null = null;

/** The wasm module is initialised exactly once per page, whoever asks first. */
export async function initRapier(): Promise<void> {
  if (!initPromise) {
    initPromise = import("@dimforge/rapier3d-compat").then(async (module) => {
      rapierModule = module.default;
      await rapierModule.init();
    });
  }
  await initPromise;
}

export interface PhysicsStepReport {
  /** Sub-steps actually simulated this call. */
  readonly subSteps: number;
  /** False while paused, or when the accumulator had not reached one step yet. */
  readonly stepped: boolean;
  /** Wall clock spent inside world.step() this call, milliseconds. */
  readonly stepMs: number;
}

export class PhysicsRuntime {
  readonly world: World;
  readonly fixedStep: number;
  readonly maxSubSteps: number;
  readonly maxFrameDelta: number;
  paused = false;
  /** Total sub-steps since construction; the exit test asserts it stops growing. */
  stepCount = 0;
  lastSubSteps = 0;
  lastStepMs = 0;
  /** Frames whose backlog was clamped away, i.e. background-tab returns. */
  clampedFrames = 0;
  private accumulator = 0;
  private disposed = false;
  private joints: ImpulseJoint[] = [];
  private readonly pendingBodies: RigidBody[] = [];

  /** Called before every sub-step, with the fixed dt. Kinematic targets go here. */
  onBeforeStep: ((dt: number) => void) | null = null;
  /** Called after every sub-step, with the fixed dt. Buoyancy forces go here. */
  onAfterStep: ((dt: number) => void) | null = null;

  constructor(params = BRIDGEHEAD_PHYSICS) {
    this.fixedStep = params.fixedStep;
    this.maxSubSteps = params.maxSubSteps;
    this.maxFrameDelta = params.maxFrameDelta;
    this.world = new (rapier().World)({ x: 0, y: params.gravityY, z: 0 });
    this.world.timestep = params.fixedStep;
  }

  get disposedState(): boolean {
    return this.disposed;
  }

  /** Registers a joint so dispose() frees it even if the owner forgot. */
  trackJoint(joint: ImpulseJoint): ImpulseJoint {
    this.joints.push(joint);
    return joint;
  }

  untrackJoint(joint: ImpulseJoint): void {
    const index = this.joints.indexOf(joint);
    if (index >= 0) this.joints.splice(index, 1);
  }

  /** Bodies that must be freed on dispose even when no scene object owns them. */
  trackBody(body: RigidBody): RigidBody {
    this.pendingBodies.push(body);
    return body;
  }

  advance(frameDelta: number): PhysicsStepReport {
    if (this.disposed) return { subSteps: 0, stepped: false, stepMs: 0 };
    const delta = Number.isFinite(frameDelta) ? Math.min(Math.max(frameDelta, 0), this.maxFrameDelta) : 0;
    if (delta < this.maxFrameDelta && frameDelta > this.maxFrameDelta) this.clampedFrames += 1;
    if (!this.paused) this.accumulator += delta;
    let subSteps = 0;
    const startedAt = performance.now();
    while (this.accumulator >= this.fixedStep && subSteps < this.maxSubSteps) {
      this.onBeforeStep?.(this.fixedStep);
      this.world.step();
      this.onAfterStep?.(this.fixedStep);
      this.accumulator -= this.fixedStep;
      subSteps += 1;
      this.stepCount += 1;
    }
    if (subSteps === this.maxSubSteps) {
      // A stalled frame owes more than five steps; pay five and drop the debt.
      if (this.accumulator > this.fixedStep) this.clampedFrames += 1;
      this.accumulator = Math.min(this.accumulator, this.fixedStep * 0.5);
    }
    const stepMs = performance.now() - startedAt;
    this.lastSubSteps = subSteps;
    this.lastStepMs = stepMs;
    return { subSteps, stepped: subSteps > 0, stepMs };
  }

  resetClock(): void {
    this.accumulator = 0;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.onBeforeStep = null;
    this.onAfterStep = null;
    for (const joint of this.joints) {
      try {
        this.world.removeImpulseJoint(joint, true);
      } catch {
        // Already gone with its body; freeing the world covers the rest.
      }
    }
    this.joints = [];
    this.pendingBodies.length = 0;
    this.world.free();
  }
}
