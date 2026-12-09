/**
 * Composition root of the bridgehead test stand: one Rapier world, one water field,
 * the cargo crew and the moored barge, plus the switches the debug panel drives.
 *
 * The render layer owns nothing simulate-able: it reads getStatus() and body poses.
 */

import { BRIDGEHEAD_ENVIRONMENT, BRIDGEHEAD_LAYOUT } from "./bridgehead-config";
import type { BridgeheadLayout } from "./bridgehead-config";
import { CargoCarry } from "./cargo-carry";
import type { CargoStatus } from "./cargo-carry";
import { RiverBoat } from "./river-boat";
import type { BoatStatus } from "./river-boat";
import { createWaterFieldState, sampleCurrentVelocity, sampleWindForceDirection } from "./wave-field";
import type { WaterFieldState } from "./wave-field";
import { initRapier, PhysicsRuntime } from "./physics-runtime";
import type { PhysicsStepReport } from "./physics-runtime";
import { buildStaticColliders } from "./static-colliders";
import type { StaticColliderSet } from "./static-colliders";

export interface BridgeheadWaterStatus {
  readonly flowDirX: number;
  readonly flowDirZ: number;
  readonly flowSpeed: number;
  readonly windDirX: number;
  readonly windDirZ: number;
  readonly windStrength: number;
  readonly windEnabled: boolean;
  readonly time: number;
  /** Surface velocity the hull drag actually sees, metres per second. */
  readonly currentX: number;
  readonly currentZ: number;
}

export interface BridgeheadStatus {
  readonly paused: boolean;
  readonly fixedStep: number;
  readonly stepCount: number;
  readonly subSteps: number;
  readonly stepMs: number;
  readonly clampedFrames: number;
  readonly bodyCount: number;
  readonly colliderCount: number;
  /** Seconds the crate has been held in the current carry, 0 when idle. */
  readonly carryElapsedSeconds: number;
  /** Duration of the last completed carry, seconds; 0 before the first delivery. */
  readonly lastCarrySeconds: number;
  readonly cargo: CargoStatus;
  readonly boat: BoatStatus;
  readonly water: BridgeheadWaterStatus;
}

const SPEED_SCALE_MIN = 0.3;
const SPEED_SCALE_MAX = 2.5;

export class BridgeheadSimulation {
  readonly layout: BridgeheadLayout;
  readonly runtime: PhysicsRuntime;
  readonly field: WaterFieldState;
  readonly cargo: CargoCarry;
  readonly boat: RiverBoat;
  private readonly statics: StaticColliderSet;
  private previousPhase: CargoStatus["phase"];
  private carryStartTime = -1;
  private lastCarrySeconds = 0;
  private disposed = false;
  /** Last status taken while the world was alive; the exit check reads this. */
  private cachedStatus: BridgeheadStatus | null = null;
  /** Strength to restore when the wind is switched back on, so a toggle never kills it. */
  private lastWindStrength = BRIDGEHEAD_ENVIRONMENT.windStrength;

  private constructor(layout: BridgeheadLayout) {
    this.layout = layout;
    this.runtime = new PhysicsRuntime();
    this.statics = buildStaticColliders(this.runtime.world, layout);
    this.field = createWaterFieldState();
    this.cargo = new CargoCarry(this.runtime.world, layout);
    this.boat = new RiverBoat(this.runtime.world, this.field, layout);
    this.previousPhase = this.cargo.getStatus().phase;
    // Order matters: field time drives the wave the hull samples, and both the
    // crew and the barge push their forces before the solver runs.
    this.runtime.onBeforeStep = (dt: number) => {
      this.field.time += dt;
      this.cargo.step(dt);
      this.boat.step(dt);
    };
  }

  static async create(layout: BridgeheadLayout = BRIDGEHEAD_LAYOUT): Promise<BridgeheadSimulation> {
    await initRapier();
    return new BridgeheadSimulation(layout);
  }

  /** Advances the fixed-step world; the render loop calls this once per frame. */
  update(frameDelta: number): PhysicsStepReport {
    if (this.disposed) return { subSteps: 0, stepped: false, stepMs: 0 };
    const report = this.runtime.advance(frameDelta);
    this.trackCarryTiming();
    return report;
  }

  private trackCarryTiming(): void {
    const phase = this.cargo.getStatus().phase;
    if (phase === this.previousPhase) return;
    if (phase === "carrying") {
      this.carryStartTime = this.field.time;
    } else if (phase === "delivered" && this.carryStartTime >= 0) {
      this.lastCarrySeconds = this.field.time - this.carryStartTime;
      this.carryStartTime = -1;
    } else if (phase === "dropped") {
      this.carryStartTime = -1;
    }
    this.previousPhase = phase;
  }

  setPaused(paused: boolean): void {
    this.runtime.paused = paused;
  }

  get paused(): boolean {
    return this.runtime.paused;
  }

  /** Returns the wind state after the toggle, matching getStatus().water. */
  toggleWind(): boolean {
    this.field.windEnabled = !this.field.windEnabled;
    if (this.field.windEnabled) {
      this.field.windStrength = this.lastWindStrength;
    } else {
      if (this.field.windStrength > 0) this.lastWindStrength = this.field.windStrength;
      this.field.windStrength = 0;
    }
    return this.field.windEnabled;
  }

  setWind(dirX: number, dirZ: number, strength: number): void {
    const length = Math.hypot(dirX, dirZ);
    if (length > 1e-6) {
      this.field.windDirX = dirX / length;
      this.field.windDirZ = dirZ / length;
    }
    this.field.windStrength = Number.isFinite(strength) ? Math.min(Math.max(strength, 0), 1) : 0;
    this.field.windEnabled = this.field.windStrength > 0;
  }

  setWaterCurrent(dirX: number, dirZ: number, speed: number): void {
    const length = Math.hypot(dirX, dirZ);
    if (length > 1e-6) {
      this.field.flowDirX = dirX / length;
      this.field.flowDirZ = dirZ / length;
    }
    this.field.flowSpeed = Number.isFinite(speed) ? Math.min(Math.max(speed, 0), 3) : 0;
  }

  /** Scales the crew walking speed; 1 is BRIDGEHEAD_PHYSICS.worker.speed. */
  setCarrySpeedScale(scale: number): void {
    const clamped = Number.isFinite(scale) ? Math.min(Math.max(scale, SPEED_SCALE_MIN), SPEED_SCALE_MAX) : 1;
    this.cargo.setSpeedScale(clamped);
  }

  resetCargo(): void {
    this.cargo.reset();
    this.previousPhase = this.cargo.getStatus().phase;
    this.carryStartTime = -1;
  }

  reset(): void {
    this.resetCargo();
    this.boat.reset();
  }

  getStatus(): BridgeheadStatus {
    // Everything below reads wasm memory, which dispose() has already released.
    if (this.disposed) {
      if (!this.cachedStatus) throw new Error("bridgehead simulation disposed before a status was taken");
      return { ...this.cachedStatus, bodyCount: 0, colliderCount: 0 };
    }
    const water = this.field;
    const current = sampleCurrentVelocity(water);
    const windDir = sampleWindForceDirection(water);
    const status: BridgeheadStatus = {
      paused: this.runtime.paused,
      fixedStep: this.runtime.fixedStep,
      stepCount: this.runtime.stepCount,
      subSteps: this.runtime.lastSubSteps,
      stepMs: this.runtime.lastStepMs,
      clampedFrames: this.runtime.clampedFrames,
      // Read after dispose() would touch a freed wasm world, so report zero instead.
      bodyCount: this.disposed ? 0 : this.runtime.world.bodies.len(),
      colliderCount: this.disposed ? 0 : this.runtime.world.colliders.len(),
      carryElapsedSeconds: this.carryStartTime >= 0 ? water.time - this.carryStartTime : 0,
      lastCarrySeconds: this.lastCarrySeconds,
      cargo: this.cargo.getStatus(),
      boat: this.boat.getStatus(),
      water: {
        flowDirX: water.flowDirX,
        flowDirZ: water.flowDirZ,
        flowSpeed: water.flowSpeed,
        windDirX: windDir.x,
        windDirZ: windDir.z,
        windStrength: water.windEnabled ? water.windStrength : 0,
        windEnabled: water.windEnabled,
        time: water.time,
        currentX: current.x,
        currentZ: current.z,
      },
    };
    this.cachedStatus = status;
    return status;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    // Bodies first, then the world: freeing twice would be a wasm trap.
    this.cargo.dispose();
    this.boat.dispose();
    this.statics.dispose();
    this.runtime.dispose();
  }
}
