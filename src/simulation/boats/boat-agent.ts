import type { WorldPoint3 } from "../../world/coordinates";
import type { BoatPreset } from "../../world/boats/boat-presets";
import type { Bridge, RiverSystem } from "../../world/types/historical";
import { needsMastLowering, type BridgeClearanceConfig } from "../bridge-navigation/bridge-clearance";
import { MastController } from "../bridge-navigation/mast-control";
import { isInBridgeZone, isPastBridge, isUnderArch } from "../bridge-navigation/bridge-traffic-zone";
import type { BoatBridgeScheduler } from "../bridge-navigation/boat-bridge-scheduler";
import { sampleVehiclePolyline } from "../vehicles/vehicle-movement";
import { angleDelta, normalizeAngle, turnHeading } from "../vehicles/vehicle-steering";
import type { BoatEntity, BoatFrame, BoatNavigationState, BoatRoute } from "./boat-types";

export interface BridgePass {
  bridge: Bridge;
  clearance: BridgeClearanceConfig;
}

/** Clears a dock slot this close to the slot centre. */
export const BERTH_RADIUS = 1.4;
const BERTH_APPROACH = 26;
/** Largest translation a single berth() call may apply, in metres. */
const BERTH_STEP = 0.6;
/** Yaw limit while manoeuvring into a berth, radians per simulated second. */
const BERTH_TURN_RATE = 1.2;
/** Position and heading tolerances that count as moored. */
const BERTH_POSITION_TOLERANCE = 0.05;
const BERTH_HEADING_TOLERANCE = 0.03;
/** Distance from the berth axis that still counts as lined up, in metres. */
const BERTH_AXIS_TOLERANCE = 0.03;
/** Bearing error above which the boat swings before it creeps, in radians. */
const BERTH_BEARING_TOLERANCE = 0.5;
/** Heading error the boat removes before it slides in, in radians. */
const BERTH_ALIGN_TOLERANCE = 0.12;

export class BoatAgent {
  readonly frame: BoatFrame;
  private readonly mast: MastController;
  private loweringCount = 0;
  private arrived = false;

  constructor(id: string, preset: BoatPreset, homeSlotId: string | null, spawn: WorldPoint3, heading: number) {
    const entity: BoatEntity = {
      id,
      type: preset.type,
      position: { ...spawn },
      heading,
      length: preset.length,
      width: preset.width,
      draft: preset.draft,
      mastHeight: preset.mastHeight,
      currentSpeed: 0,
      maxSpeed: preset.speed,
      cargoCapacity: preset.capacity,
      currentCargo: 0,
      navigationState: "anchored",
    };
    this.mast = new MastController(preset);
    this.frame = {
      entity,
      preset,
      route: null,
      travelledDistance: 0,
      homeSlotId,
      targetSlotId: null,
      taskId: null,
      blockedReason: null,
      waitingForBridge: null,
      bridgePassed: [],
      mast: this.mast.status(),
    };
  }

  get id(): string {
    return this.frame.entity.id;
  }

  get state(): BoatNavigationState {
    return this.frame.entity.navigationState;
  }

  get hasRoute(): boolean {
    return this.frame.route !== null && !this.arrived;
  }

  setState(state: BoatNavigationState): void {
    this.frame.entity.navigationState = state;
  }

  get mastController(): MastController {
    return this.mast;
  }

  get mastLowerings(): number {
    return this.loweringCount;
  }

  setRoute(route: BoatRoute, targetSlotId: string | null, taskId: string | null): void {
    this.frame.route = route;
    this.frame.travelledDistance = 0;
    this.frame.targetSlotId = targetSlotId;
    this.frame.taskId = taskId;
    this.frame.blockedReason = null;
    this.frame.bridgePassed = [];
    this.arrived = false;
    const first = route.points[0];
    const second = route.points[1];
    if (first && second) {
      this.frame.entity.position = { ...first };
      this.frame.entity.heading = Math.atan2(second.x - first.x, second.z - first.z);
    }
    this.setState("departing");
  }

  clearRoute(): void {
    this.frame.route = null;
    this.frame.travelledDistance = 0;
    this.frame.taskId = null;
    this.frame.entity.currentSpeed = 0;
  }

  private requestMast(raised: boolean): void {
    const wasLowering = this.mast.status().state === "lowering";
    this.mast.request(raised);
    if (!raised && !wasLowering && this.mast.status().state === "lowering") this.loweringCount += 1;
  }

  release(reason: string): void {
    this.frame.blockedReason = reason;
    this.frame.entity.currentSpeed = 0;
    this.setState("anchored");
  }

  block(reason: string): void {
    this.frame.blockedReason = reason;
    this.frame.entity.currentSpeed = 0;
    this.setState("blocked");
  }

  /**
   * Bridge handshake: slows before the arch, lowers the mast, waits for the
   * reservation, then raises it again once clear.
   */
  updateBridge(seconds: number, minute: number, passes: BridgePass[], scheduler: BoatBridgeScheduler, river: RiverSystem | undefined): boolean {
    this.mast.advance(seconds);
    const position = this.frame.entity.position;
    // A boat finishing its route at a berth must dock first: gating it on the
    // arch left it waiting under a bridge that it had already cleared.
    if (this.frame.targetSlotId !== null && this.frame.route) {
      const remaining = this.frame.route.totalDistance - this.frame.travelledDistance;
      if (remaining <= BERTH_APPROACH) {
        this.frame.waitingForBridge = null;
        this.frame.mast = this.mast.status();
        return false;
      }
    }

    // Leaving an arch without crossing it must free the reservation, otherwise
    // the next boat waits on a boat that is already downstream.
    for (const pass of passes) {
      const inZone = isInBridgeZone(position, pass.bridge, pass.clearance, 6);
      const under = isUnderArch(position, pass.bridge, pass.clearance);
      if (inZone || under) continue;
      if (!this.frame.bridgePassed.includes(pass.bridge.id)) continue;
      this.frame.bridgePassed = this.frame.bridgePassed.filter((id) => id !== pass.bridge.id);
      scheduler.release(pass.bridge.id, this.id);
    }

    if (!this.frame.route) {
      this.mast.request(true);
      this.frame.mast = this.mast.status();
      this.frame.waitingForBridge = null;
      return false;
    }

    // Only the arch the boat is actually inside may drive the mast; touching
    // the other bridge's state made the mast flap up and down all voyage.
    const active = passes.find(
      (pass) =>
        isInBridgeZone(position, pass.bridge, pass.clearance, 6) ||
        isUnderArch(position, pass.bridge, pass.clearance),
    );
    if (!active) {
      this.mast.request(true);
      this.frame.waitingForBridge = null;
      this.frame.mast = this.mast.status();
      return false;
    }

    const mustLower = needsMastLowering(this.frame.preset.mastHeight, active.clearance) || river === undefined;
    if (mustLower) {
      this.requestMast(false);
      if (!this.mast.isDown) {
        this.frame.waitingForBridge = active.bridge.name;
        this.setState("waiting");
        this.frame.mast = this.mast.status();
        return true;
      }
    }
    if (!scheduler.canEnter(active.bridge.id, this.id, minute)) {
      this.frame.waitingForBridge = active.bridge.name;
      this.setState("waiting");
      this.frame.mast = this.mast.status();
      return true;
    }
    const under = isUnderArch(position, active.bridge, active.clearance);
    if (under && !this.frame.bridgePassed.includes(active.bridge.id)) {
      scheduler.enter(active.bridge.id, this.id, minute, this.estimateCrossingMinutes(active.clearance));
      this.frame.bridgePassed.push(active.bridge.id);
    }
    const headingSign = this.frame.entity.heading >= 0 ? 1 : -1;
    if (isPastBridge(position, active.bridge, active.clearance, headingSign)) {
      scheduler.release(active.bridge.id, this.id);
    }
    this.frame.waitingForBridge = null;
    this.frame.mast = this.mast.status();
    return false;
  }

  estimateCrossingMinutes(clearance: BridgeClearanceConfig): number {
    const distance = clearance.openingWidth + 12;
    return Math.max(1, Math.ceil(distance / Math.max(0.4, this.frame.preset.speed) / 60) + 1);
  }

  /** Advances by simulated seconds and returns metres covered. */
  advance(seconds: number, bridgedHold = false): number {
    const route = this.frame.route;
    if (!route) {
      this.frame.entity.currentSpeed = 0;
      return 0;
    }
    if (seconds <= 0) return 0;
    // A boat that reached the end of its route keeps that endpoint as the
    // berth manoeuvre's starting point. Re-applying it here every tick would
    // drag the hull back and the finite-speed berth could never converge.
    if (this.arrived) {
      this.frame.entity.currentSpeed = 0;
      return 0;
    }
    const remainingToEnd = route.totalDistance - this.frame.travelledDistance;
    const approaching = this.frame.targetSlotId !== null && remainingToEnd <= BERTH_APPROACH;
    if (!approaching && !["departing", "sailing", "waiting", "arrived"].includes(this.state)) {
      this.frame.entity.currentSpeed = 0;
      return 0;
    }
    if (bridgedHold) {
      this.frame.entity.currentSpeed = 0;
      return 0;
    }
    let speed = this.frame.preset.speed;
    if (approaching) speed *= 0.55;
    if (this.state === "docking") speed = 0.5;
    this.frame.entity.currentSpeed = speed;
    this.setState(approaching ? "approaching" : "sailing");
    const metres = speed * seconds;
    this.frame.travelledDistance += metres;
    if (this.frame.travelledDistance >= route.totalDistance) {
      this.frame.travelledDistance = route.totalDistance;
      const end = route.points[route.points.length - 1];
      if (end) this.frame.entity.position = { ...end };
      this.frame.entity.currentSpeed = 0;
      this.arrived = true;
      this.setState(this.frame.targetSlotId ? "docking" : "arrived");
      return metres;
    }
    const sample = sampleVehiclePolyline(route.points, this.frame.travelledDistance, Math.max(3, this.frame.preset.length));
    this.frame.entity.position = sample.position;
    this.frame.entity.heading = turnHeading(this.frame.entity.heading, sample.heading, seconds, 0.5);
    return metres;
  }

  /**
   * Manoeuvres onto a berth at a finite speed. A boat that is still off the
   * berth axis creeps towards the slot; once lined up it swings onto the berth
   * heading and then slides in along `approachDirection` only. Returns true
   * when position and heading have both converged on the slot.
   */
  berth(
    slotPosition: WorldPoint3,
    slotHeading: number,
    seconds = 1,
    approachDirection?: { x: number; z: number },
  ): boolean {
    const entity = this.frame.entity;
    this.setState("docking");

    const dx = slotPosition.x - entity.position.x;
    const dz = slotPosition.z - entity.position.z;
    const distance = Math.hypot(dx, dz);
    const headingError = angleDelta(entity.heading, slotHeading);

    if (distance <= BERTH_POSITION_TOLERANCE && Math.abs(headingError) <= BERTH_HEADING_TOLERANCE) {
      entity.position = { ...slotPosition };
      entity.heading = normalizeAngle(slotHeading);
      entity.currentSpeed = 0;
      return true;
    }

    // The berth axis is the line a moored hull lies on. The slot generator
    // hands that tangent out, so a caller that has it keeps the entry exact.
    const axisX = approachDirection ? approachDirection.x : Math.sin(slotHeading);
    const axisZ = approachDirection ? approachDirection.z : Math.cos(slotHeading);
    const axisLength = Math.hypot(axisX, axisZ) || 1;
    const ax = axisX / axisLength;
    const az = axisZ / axisLength;
    const along = dx * ax + dz * az;
    const offLine = Math.abs(dx * -az + dz * ax);
    const linedUp = distance <= BERTH_RADIUS * 3 && offLine <= BERTH_AXIS_TOLERANCE;

    if (!linedUp) return this.creepToward(slotPosition, seconds);

    // Final approach: remove the heading error in place, then move along the
    // berth axis alone so the hull never cuts across the channel sideways.
    if (Math.abs(headingError) > BERTH_ALIGN_TOLERANCE) {
      entity.heading = turnHeading(entity.heading, slotHeading, seconds, BERTH_TURN_RATE);
      entity.currentSpeed = 0;
      return false;
    }
    const step = Math.min(BERTH_STEP, Math.abs(along));
    entity.heading = turnHeading(entity.heading, slotHeading, seconds, BERTH_TURN_RATE);
    entity.position = {
      x: entity.position.x + ax * Math.sign(along) * step,
      y: slotPosition.y,
      z: entity.position.z + az * Math.sign(along) * step,
    };
    return false;
  }

  /** Creeps towards a berth the boat is not lined up with yet. */
  private creepToward(slotPosition: WorldPoint3, seconds: number): false {
    const entity = this.frame.entity;
    const bearing = Math.atan2(slotPosition.x - entity.position.x, slotPosition.z - entity.position.z);
    entity.heading = turnHeading(entity.heading, bearing, seconds, BERTH_TURN_RATE);
    if (Math.abs(angleDelta(entity.heading, bearing)) > BERTH_BEARING_TOLERANCE) {
      entity.currentSpeed = 0;
      return false;
    }
    const distance = Math.hypot(slotPosition.x - entity.position.x, slotPosition.z - entity.position.z);
    const step = Math.min(BERTH_STEP, distance);
    entity.position = {
      x: entity.position.x + Math.sin(entity.heading) * step,
      y: slotPosition.y,
      z: entity.position.z + Math.cos(entity.heading) * step,
    };
    return false;
  }

  transform() {
    return {
      boatId: this.id,
      type: this.frame.entity.type,
      position: { ...this.frame.entity.position },
      heading: this.frame.entity.heading,
      speed: this.frame.entity.currentSpeed,
      mast: this.frame.mast,
      navigationState: this.state,
      cargo: this.frame.entity.currentCargo,
      capacity: this.frame.entity.cargoCapacity,
      crew: this.frame.preset.crew,
      hasRoute: this.frame.route !== null,
    };
  }
}
