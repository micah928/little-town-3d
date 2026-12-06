import type { VehiclePreset } from "../../world/vehicles/vehicle-presets";
import type { VehicleRoute } from "../vehicle-navigation/vehicle-route-builder";
import { effectiveSpeed, sampleVehiclePolyline } from "./vehicle-movement";
import { advanceWheelAngle, turnHeading } from "./vehicle-steering";
import type { VehicleEntity, VehicleFrame, VehicleMovementState } from "./vehicle-types";

export interface VehicleStepContext {
  pedestrianAhead: number;
  gapAhead: number;
  waitingForPass: boolean;
}

/**
 * One moving vehicle. It owns no geometry and never reads the scene: the
 * renderer pulls its transform each frame instead.
 */
export class VehicleAgent {
  readonly frame: VehicleFrame;
  private arrived = false;
  /** Seconds spent standing still; a long stall lets the cart creep out of a jam. */
  private stallSeconds = 0;

  constructor(id: string, preset: VehiclePreset, homeZoneId: string, spawn: { x: number; y: number; z: number }) {
    const entity: VehicleEntity = {
      id,
      type: preset.type,
      position: { ...spawn },
      rotation: 0,
      width: preset.width,
      length: preset.length,
      height: preset.height,
      speed: 0,
      maxSpeed: preset.speed,
      capacity: preset.capacity,
      currentLoad: 0,
      movementState: "idle",
    };
    this.frame = {
      entity,
      route: null,
      travelledDistance: 0,
      wheelAngle: 0,
      crewIds: [],
      taskId: null,
      blockedReason: null,
      waitingSince: null,
      speedCap: preset.speed,
    };
    this._homeZoneId = homeZoneId;
  }

  private _homeZoneId: string;

  get homeZoneId(): string {
    return this._homeZoneId;
  }

  /** The next dispatch starts from wherever this vehicle finished its last trip. */
  setHomeZone(zoneId: string): void {
    this._homeZoneId = zoneId;
  }

  get id(): string {
    return this.frame.entity.id;
  }

  get hasRoute(): boolean {
    return this.frame.route !== null && !this.arrived;
  }

  get hasArrived(): boolean {
    return this.arrived;
  }

  get progress(): number {
    const route = this.frame.route;
    if (!route || route.totalDistance <= 0) return 0;
    return Math.min(1, this.frame.travelledDistance / route.totalDistance);
  }

  state(): VehicleMovementState {
    return this.frame.entity.movementState;
  }

  setState(state: VehicleMovementState): void {
    this.frame.entity.movementState = state;
    if (state !== "waiting") this.frame.waitingSince = null;
  }

  assignRoute(route: VehicleRoute, taskId: string | null, speedCap: number): void {
    this.stallSeconds = 0;
    this.frame.route = route;
    this.frame.travelledDistance = 0;
    this.frame.taskId = taskId;
    this.frame.speedCap = speedCap;
    this.frame.blockedReason = null;
    this.arrived = false;
    this.frame.entity.routeId = route.id;
    const first = route.points[0];
    const second = route.points[1];
    if (first && second) {
      this.frame.entity.position = { ...first };
      this.frame.entity.rotation = Math.atan2(second.x - first.x, second.z - first.z);
    }
    this.setState("ready");
  }

  clearRoute(): void {
    this.frame.route = null;
    this.frame.travelledDistance = 0;
    this.frame.taskId = null;
    this.arrived = false;
    this.frame.entity.routeId = undefined;
    this.frame.entity.speed = 0;
    this.setState("idle");
  }

  block(reason: string): void {
    this.frame.blockedReason = reason;
    this.frame.entity.speed = 0;
    this.setState("blocked");
  }

  /** Abandons an attempt without taking the vehicle out of service. */
  release(reason: string): void {
    this.frame.blockedReason = reason;
    this.frame.entity.speed = 0;
    this.arrived = false;
    this.setState("idle");
  }

  /** Advances by simulated seconds; returns the metres covered. */
  advance(seconds: number, context: VehicleStepContext, speedFactor = 1): number {
    const route = this.frame.route;
    if (!route || seconds <= 0) return 0;
    // Arrived vehicles wait for the port layer to unload them; driving further
    // would overwrite that state on every step.
    const state = this.state();
    if (state === "blocked" || state === "arrived" || state === "unloading" || state === "loading") return 0;
    const projected = sampleVehiclePolyline(route.points, this.frame.travelledDistance);
    if (context.waitingForPass) {
      this.frame.entity.speed = 0;
      this.stallSeconds += seconds;
      if (this.state() !== "waiting") {
        this.setState("waiting");
        this.frame.waitingSince = this.frame.waitingSince ?? 0;
      }
      return 0;
    }
    let targetSpeed =
      effectiveSpeed({
        baseSpeed: this.frame.entity.maxSpeed,
        speedCap: this.frame.speedCap,
        nearCorner: projected.nearCorner,
        pedestrianAhead: context.pedestrianAhead,
        gapAhead: context.gapAhead,
        vehicleLength: this.frame.entity.length,
      }) * speedFactor;
    // Two carts facing each other both read the other as "ahead" and freeze.
    // After a long standstill the lowest-id one creeps out instead of waiting
    // forever, which keeps the jam from becoming permanent.
    if (targetSpeed <= 0.01 && this.stallSeconds > 90 && context.pedestrianAhead === 0) {
      targetSpeed = Math.min(0.35, this.frame.entity.maxSpeed * 0.3);
    }
    this.frame.entity.speed = targetSpeed;
    if (targetSpeed <= 0.01) {
      this.stallSeconds += seconds;
      this.setState("waiting");
      this.frame.waitingSince = this.frame.waitingSince ?? 0;
      return 0;
    }
    this.setState(projected.nearCorner ? "turning" : context.gapAhead < 6 ? "slowing" : "moving");
    const metres = targetSpeed * seconds;
    this.frame.travelledDistance += metres;
    if (this.frame.travelledDistance >= route.totalDistance) {
      this.frame.travelledDistance = route.totalDistance;
      const end = route.points[route.points.length - 1];
      if (end) this.frame.entity.position = { ...end };
      this.frame.entity.speed = 0;
      this.arrived = true;
      this.setState("arrived");
      return metres;
    }
    const sample = sampleVehiclePolyline(route.points, this.frame.travelledDistance);
    this.frame.entity.position = sample.position;
    this.frame.entity.rotation = turnHeading(this.frame.entity.rotation, sample.heading, seconds);
    this.frame.wheelAngle = advanceWheelAngle(this.frame.wheelAngle, metres, 0.42);
    this.frame.waitingSince = null;
    this.stallSeconds = 0;
    return metres;
  }
}
