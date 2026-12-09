/**
 * Two porters carry one crate with two fixed impulse joints. Nothing here moves
 * the crate by hand: each porter is a kinematic capsule driven by the Rapier
 * character controller, and the joints are what lift and tow the crate.
 *
 * Physical failure modes this module reports instead of hiding:
 * - if the two porters drift further apart than the joints allow, the joints are
 *   released and the crate drops (phase "dropped");
 * - if the crate slips off the carried pose, the drop happens where physics put it.
 */

import { rapier } from "./physics-runtime";
import type {
  Collider,
  ImpulseJoint,
  KinematicCharacterController,
  RigidBody,
  World,
} from "@dimforge/rapier3d-compat";
import { BRIDGEHEAD_LAYOUT, BRIDGEHEAD_PHYSICS } from "./bridgehead-config";
import type {
  BridgeheadLayout,
  CarryParams,
  CrateParams,
  WorkerParams,
} from "./bridgehead-config";
import { BODY_GROUP, collisionGroups } from "./collision-groups";

/** Shared with the barge; a crate that is carried ignores its two carriers. */
export const CARRY_GROUP = BODY_GROUP;

const STATIC_ONLY = CARRY_GROUP.static;
const CRATE_FREE_FILTER = CARRY_GROUP.static | CARRY_GROUP.boat;
const WORKER_FILTER = CARRY_GROUP.static | CARRY_GROUP.crate;

export type CarryPhase = "waiting" | "approach" | "carrying" | "settling" | "delivered" | "dropped";

export interface CargoStatus {
  readonly phase: CarryPhase;
  readonly waypoint: number;
  readonly waypoints: number;
  readonly carried: boolean;
  readonly jointCount: number;
  readonly crate: { readonly x: number; readonly y: number; readonly z: number };
  readonly porters: readonly { readonly x: number; readonly y: number; readonly z: number }[];
  /** Metres between the two porters minus their nominal formation width. */
  readonly strain: number;
  /** Horizontal distance from the crate to the drop point. */
  readonly dropError: number;
  readonly settleSeconds: number;
  readonly deliveries: number;
  readonly drops: number;
}

interface Slot {
  readonly x: number;
  readonly z: number;
}

interface Porter {
  readonly body: RigidBody;
  readonly collider: Collider;
  readonly controller: KinematicCharacterController;
  /** -1 stands left of the crate, +1 right of it; the crate axis is world X. */
  readonly side: number;
}

const PORTER_HEIGHT_OFFSET = BRIDGEHEAD_PHYSICS.worker.halfHeight + BRIDGEHEAD_PHYSICS.worker.radius;

export class CargoCarry {
  private readonly world: World;
  private readonly layout: BridgeheadLayout;
  private readonly workers: WorkerParams;
  private readonly crateParams: CrateParams;
  private readonly carryParams: CarryParams;
  private readonly route: readonly Slot[];
  private readonly porters: readonly Porter[];
  readonly crateBody: RigidBody;
  private readonly crateCollider: Collider;
  private joints: ImpulseJoint[] = [];
  private phase: CarryPhase = "waiting";
  private waypointIndex = 0;
  private attachTimer = 0;
  private settleTimer = 0;
  private deliveries = 0;
  private drops = 0;
  /** Multiplier on the configured walking speed; the panel can slow the crew. */
  private speedScale = 1;

  constructor(world: World, layout: BridgeheadLayout = BRIDGEHEAD_LAYOUT) {
    this.world = world;
    this.layout = layout;
    this.workers = BRIDGEHEAD_PHYSICS.worker;
    this.crateParams = BRIDGEHEAD_PHYSICS.crate;
    this.carryParams = BRIDGEHEAD_PHYSICS.carry;
    this.route = [
      { x: layout.cargoStart.x, z: layout.cargoStart.z },
      ...layout.route,
      // The crate trails the porter slots by the joint compliance, so the last
      // waypoint sits one carry-forward beyond the drop point.
      { x: layout.dropPoint.x, z: layout.dropPoint.z + this.workers.carryForward * 4 },
    ];

    const crate = BRIDGEHEAD_PHYSICS.crate;
    this.crateBody = world.createRigidBody(
      rapier().RigidBodyDesc.dynamic()
        .setTranslation(layout.cargoStart.x, this.carryCenterY(), layout.cargoStart.z)
        .setLinearDamping(crate.linearDamping)
        .setAngularDamping(crate.angularDamping)
        .setCcdEnabled(true),
    );
    this.crateCollider = world.createCollider(
      rapier().ColliderDesc.cuboid(crate.width / 2, crate.height / 2, crate.depth / 2)
        .setMass(crate.mass)
        .setFriction(crate.friction)
        .setRestitution(crate.restitution)
        .setCollisionGroups(collisionGroups(CARRY_GROUP.crate, CRATE_FREE_FILTER)),
      this.crateBody,
    );

    const spawn = this.spawnSlots();
    this.porters = spawn.map((slot, index) => this.createPorter(slot, index === 0 ? -1 : 1));
  }

  /** World Y of the crate centre while it is held at carry height. */
  private carryCenterY(): number {
    return this.layout.groundTopY + this.workers.carryHeight;
  }

  private slotFor(waypoint: Slot, side: number): Slot {
    return {
      x: waypoint.x + side * this.workers.lateralOffset,
      z: waypoint.z - this.workers.carryForward,
    };
  }

  private spawnSlots(): readonly Slot[] {
    const first = this.route[0];
    const back = { x: first.x, z: first.z - 1.4 };
    return [this.slotFor(back, -1), this.slotFor(back, 1)];
  }

  private createPorter(slot: Slot, side: number): Porter {
    const y = this.layout.groundTopY + PORTER_HEIGHT_OFFSET;
    const body = this.world.createRigidBody(
      rapier().RigidBodyDesc.kinematicPositionBased().setTranslation(slot.x, y, slot.z),
    );
    const collider = this.world.createCollider(
      rapier().ColliderDesc.capsule(this.workers.halfHeight, this.workers.radius)
        .setFriction(0.7)
        .setCollisionGroups(collisionGroups(CARRY_GROUP.worker, WORKER_FILTER)),
      body,
    );
    const controller = this.world.createCharacterController(this.workers.kccOffset);
    controller.setUp({ x: 0, y: 1, z: 0 });
    controller.setApplyImpulsesToDynamicBodies(true);
    controller.enableAutostep(this.workers.autostepMaxHeight, this.workers.autostepMinWidth, true);
    controller.enableSnapToGround(this.workers.snapToGround);
    controller.setMaxSlopeClimbAngle((this.workers.maxSlopeClimbDeg * Math.PI) / 180);
    controller.setMinSlopeSlideAngle((this.workers.minSlopeSlideDeg * Math.PI) / 180);
    return { body, collider, controller, side };
  }

  get porterBodies(): readonly RigidBody[] {
    return this.porters.map((porter) => porter.body);
  }

  get isCarried(): boolean {
    return this.joints.length > 0;
  }

  /** Scale on BRIDGEHEAD_PHYSICS.worker.speed; 1 reproduces the tuned 9 s carry. */
  setSpeedScale(scale: number): void {
    if (!Number.isFinite(scale)) return;
    this.speedScale = Math.min(Math.max(scale, 0.2), 3);
  }

  /** One fixed sub-step of porter steering plus the carry state machine. */
  step(dt: number): void {
    if (this.phase === "delivered") return;
    this.steer(dt);
    if (this.phase === "dropped") return;
    this.advanceState(dt);
  }

  private steer(dt: number): void {
    const waypoint = this.route[Math.min(this.waypointIndex, this.route.length - 1)];
    for (const porter of this.porters) {
      const target = this.slotFor(waypoint, porter.side);
      const at = porter.body.translation();
      const dx = target.x - at.x;
      const dz = target.z - at.z;
      const distance = Math.hypot(dx, dz);
      const stride = Math.min(distance, this.workers.speed * this.speedScale * dt);
      if (stride > 1e-4) {
        porter.controller.computeColliderMovement(porter.collider, {
          x: (dx / distance) * stride,
          y: -0.5 * dt,
          z: (dz / distance) * stride,
        });
        const move = porter.controller.computedMovement();
        porter.body.setNextKinematicTranslation({
          x: at.x + move.x,
          y: at.y + move.y,
          z: at.z + move.z,
        });
      } else {
        porter.controller.computeColliderMovement(porter.collider, { x: 0, y: -0.5 * dt, z: 0 });
        const move = porter.controller.computedMovement();
        porter.body.setNextKinematicTranslation({
          x: at.x + move.x,
          y: at.y + move.y,
          z: at.z + move.z,
        });
      }
    }
  }

  private advanceState(dt: number): void {
    const atSlots = this.porters.every((porter) => this.slotError(porter) < 0.12);
    if (this.phase === "waiting" || this.phase === "approach") {
      this.phase = "approach";
      if (!atSlots) {
        this.attachTimer = 0;
        return;
      }
      this.attachTimer += dt;
      if (this.attachTimer >= this.carryParams.attachDelay && this.crateNearCarryPose(0.3)) {
        this.attach();
        this.phase = "carrying";
        this.waypointIndex = Math.min(1, this.route.length - 1);
      }
      return;
    }
    if (this.phase === "carrying") {
      const strain = this.porterSpan() - this.workers.lateralOffset * 2;
      if (strain > 0.6) {
        this.detach();
        this.phase = "dropped";
        this.drops += 1;
        return;
      }
      const onLast = this.waypointIndex >= this.route.length - 1;
      if (!onLast) {
        if (!atSlots) return;
        this.waypointIndex += 1;
        return;
      }
      const crate = this.crateBody.translation();
      const inReleaseWindow = crate.z >= this.layout.dropPoint.z - this.carryParams.releaseAhead;
      if (!inReleaseWindow && !atSlots) return;
      this.detach();
      this.phase = "settling";
      this.settleTimer = 0;
      return;
    }
    if (this.phase === "settling") {
      const crate = this.crateBody.translation();
      const speed = this.vectorLength(this.crateBody.linvel());
      const error = Math.hypot(crate.x - this.layout.dropPoint.x, crate.z - this.layout.dropPoint.z);
      if (speed < 0.25 && error < this.carryParams.dropTolerance) {
        this.settleTimer += dt;
        if (this.settleTimer >= this.carryParams.settleWindow) {
          this.phase = "delivered";
          this.deliveries += 1;
        }
      } else {
        this.settleTimer = 0;
      }
    }
  }

  private slotError(porter: Porter): number {
    const waypoint = this.route[Math.min(this.waypointIndex, this.route.length - 1)];
    const target = this.slotFor(waypoint, porter.side);
    const at = porter.body.translation();
    return Math.hypot(target.x - at.x, target.z - at.z);
  }

  private porterSpan(): number {
    const a = this.porters[0].body.translation();
    const b = this.porters[1].body.translation();
    return Math.hypot(a.x - b.x, a.z - b.z);
  }

  private crateNearCarryPose(tolerance: number): boolean {
    const crate = this.crateBody.translation();
    return (
      Math.abs(crate.y - this.carryCenterY()) < tolerance &&
      Math.hypot(crate.x - this.layout.cargoStart.x, crate.z - this.layout.cargoStart.z) < tolerance
    );
  }

  /**
   * Fixed joints from each porter to the crate face beside it. Anchors are the
   * current world pose, so attaching is a zero-displacement constraint.
   */
  private attach(): void {
    const crate = this.crateBody.translation();
    const halfWidth = this.crateParams.width / 2;
    for (const porter of this.porters) {
      const at = porter.body.translation();
      const attachX = crate.x + porter.side * halfWidth;
      const data = rapier().JointData.fixed(
        { x: attachX - at.x, y: crate.y - at.y, z: crate.z - at.z },
        { x: 0, y: 0, z: 0, w: 1 },
        { x: porter.side * halfWidth, y: 0, z: 0 },
        { x: 0, y: 0, z: 0, w: 1 },
      );
      this.joints.push(this.world.createImpulseJoint(data, porter.body, this.crateBody, true));
      if (this.carryParams.jointMode === "single") break;
    }
    this.crateCollider.setCollisionGroups(collisionGroups(CARRY_GROUP.crate, STATIC_ONLY));
  }

  /** Release both joints; the crate is dynamic cargo again from this step on. */
  detach(): void {
    for (const joint of this.joints) this.world.removeImpulseJoint(joint, true);
    this.joints = [];
    this.crateCollider.setCollisionGroups(collisionGroups(CARRY_GROUP.crate, CRATE_FREE_FILTER));
  }

  /** Puts the crate back on the loading bench and both porters behind it. */
  reset(): void {
    this.detach();
    this.phase = "waiting";
    this.waypointIndex = 0;
    this.attachTimer = 0;
    this.settleTimer = 0;
    this.crateBody.setTranslation(
      { x: this.layout.cargoStart.x, y: this.carryCenterY(), z: this.layout.cargoStart.z },
      true,
    );
    this.crateBody.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    this.crateBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.crateBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
    const spawn = this.spawnSlots();
    this.porters.forEach((porter, index) => {
      const slot = spawn[index];
      const y = this.layout.groundTopY + PORTER_HEIGHT_OFFSET;
      porter.body.setTranslation({ x: slot.x, y, z: slot.z }, true);
      porter.body.setNextKinematicTranslation({ x: slot.x, y, z: slot.z });
    });
  }

  getStatus(): CargoStatus {
    const crate = this.crateBody.translation();
    return {
      phase: this.phase,
      waypoint: this.waypointIndex,
      waypoints: this.route.length,
      carried: this.joints.length > 0,
      jointCount: this.joints.length,
      crate: { x: crate.x, y: crate.y, z: crate.z },
      porters: this.porters.map((porter) => {
        const at = porter.body.translation();
        return { x: at.x, y: at.y, z: at.z };
      }),
      strain: this.porterSpan() - this.workers.lateralOffset * 2,
      dropError: Math.hypot(crate.x - this.layout.dropPoint.x, crate.z - this.layout.dropPoint.z),
      settleSeconds: this.settleTimer,
      deliveries: this.deliveries,
      drops: this.drops,
    };
  }

  private vectorLength(v: { x: number; y: number; z: number }): number {
    return Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
  }

  dispose(): void {
    this.detach();
    for (const porter of this.porters) {
      this.world.removeRigidBody(porter.body);
      porter.controller.free();
    }
    this.world.removeRigidBody(this.crateBody);
  }
}
