/**
 * The barge. Four sample points press upward with the Archimedes force computed
 * from their own submersion in the analytic wave field, the hull drags against
 * the current, the wind pushes at a point above the centreline, and a spring
 * rope ties the bow to the quay mooring post.
 *
 * The surface is the same analytic field the water shader draws, so the boat
 * floats on the picture. This is a buoyancy approximation with real forces, not
 * a fluid solve, and the report says so.
 */

import { rapier } from "./physics-runtime";
import type { RigidBody, World } from "@dimforge/rapier3d-compat";
import { BRIDGEHEAD_LAYOUT, BRIDGEHEAD_PHYSICS } from "./bridgehead-config";
import type { BoatParams, BridgeheadLayout, MooringParams } from "./bridgehead-config";
import { BODY_GROUP, collisionGroups } from "./collision-groups";
import { sampleCurrentVelocity, sampleWaterHeight, sampleWindForceDirection } from "./wave-field";
import type { WaterFieldState } from "./wave-field";

export interface BoatStatus {
  readonly position: { readonly x: number; readonly y: number; readonly z: number };
  /** Metres of hull below the local surface at the hull centre. */
  readonly draft: number;
  readonly speed: number;
  readonly yaw: number;
  readonly roll: number;
  readonly ropeTension: number;
  readonly ropeDrawn: number;
  readonly submergedPoints: number;
  readonly windForce: number;
  readonly currentSpeed: number;
}

interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

interface Quat {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
}

function rotate(q: Quat, v: Vec3): Vec3 {
  const ix = q.w * v.x + q.y * v.z - q.z * v.y;
  const iy = q.w * v.y + q.z * v.x - q.x * v.z;
  const iz = q.w * v.z + q.x * v.y - q.y * v.x;
  const iw = -q.x * v.x - q.y * v.y - q.z * v.z;
  return {
    x: ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y,
    y: iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z,
    z: iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x,
  };
}

/** Velocity of a body-fixed point: linear plus angular cross the offset. */
function pointVelocity(lin: Vec3, ang: Vec3, r: Vec3): Vec3 {
  return {
    x: lin.x + ang.y * r.z - ang.z * r.y,
    y: lin.y + ang.z * r.x - ang.x * r.z,
    z: lin.z + ang.x * r.y - ang.y * r.x,
  };
}

function yawQuaternion(yaw: number): Quat {
  return { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
}

function yawOf(q: Quat): number {
  return Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.z * q.z));
}

function rollOf(q: Quat): number {
  return Math.atan2(2 * (q.w * q.x + q.y * q.z), 1 - 2 * (q.x * q.x + q.y * q.y));
}

const GRAVITY = 9.81;

export class RiverBoat {
  readonly body: RigidBody;
  private readonly world: World;
  private readonly layout: BridgeheadLayout;
  private readonly params: BoatParams;
  private readonly mooring: MooringParams;
  private readonly field: WaterFieldState;
  private readonly samples: readonly Vec3[];
  private ropeTension = 0;
  private ropeDrawn = 0;
  private submergedPoints = 0;
  private appliedWind = 0;

  constructor(
    world: World,
    field: WaterFieldState,
    layout: BridgeheadLayout = BRIDGEHEAD_LAYOUT,
    params: BoatParams = BRIDGEHEAD_PHYSICS.boat,
    mooring: MooringParams = BRIDGEHEAD_PHYSICS.mooring,
  ) {
    this.world = world;
    this.field = field;
    this.layout = layout;
    this.params = params;
    this.mooring = mooring;
    const hx = params.length * 0.4;
    const hz = params.width * 0.4;
    const bottom = -params.hullHeight / 2;
    this.samples = [
      { x: -hx, y: bottom, z: -hz },
      { x: -hx, y: bottom, z: hz },
      { x: hx, y: bottom, z: -hz },
      { x: hx, y: bottom, z: hz },
    ];
    const start = layout.boatStart;
    const bodyDesc = rapier().RigidBodyDesc.dynamic()
      .setTranslation(start.x, start.y, start.z)
      .setRotation(yawQuaternion(start.yaw))
      .setLinearDamping(params.linearDamping)
      .setAngularDamping(params.angularDamping)
      .setCcdEnabled(true);
    this.body = world.createRigidBody(bodyDesc);
    const colliderDesc = rapier().ColliderDesc.cuboid(params.length / 2, params.hullHeight / 2, params.width / 2)
      .setMass(params.mass)
      .setFriction(params.friction)
      .setRestitution(params.restitution)
      .setCollisionGroups(collisionGroups(BODY_GROUP.boat, BODY_GROUP.static | BODY_GROUP.crate));
    world.createCollider(colliderDesc, this.body);
  }

  /** Called by the fixed-step hook, once per physics substep. */
  step(_dt: number): void {
    // Rapier keeps an added force applied until it is reset, so every substep
    // starts from a clean force accumulator: the forces below are this step only.
    this.body.resetForces(false);
    this.body.resetTorques(false);
    const t = this.body.translation();
    const q = this.body.rotation();
    const lin = this.body.linvel();
    const ang = this.body.angvel();
    const p = this.params;
    const area = (p.length * p.width) / 4;
    let submerged = 0;
    for (const sample of this.samples) {
      const r = rotate(q, sample);
      const point = { x: t.x + r.x, y: t.y + r.y, z: t.z + r.z };
      const surface = sampleWaterHeight(point.x, point.z, this.field);
      const depth = Math.min(Math.max(surface - point.y, 0), p.maxSubmersion);
      if (depth <= 0) continue;
      submerged += 1;
      const buoyancy = p.waterDensity * GRAVITY * area * depth;
      this.body.addForceAtPoint({ x: 0, y: buoyancy, z: 0 }, point, true);
      const vPoint = pointVelocity(lin, ang, r);
      const damp = -p.verticalDamping * (depth / p.maxSubmersion) * vPoint.y;
      this.body.addForceAtPoint({ x: 0, y: damp, z: 0 }, point, true);
    }
    this.submergedPoints = submerged;
    const current = sampleCurrentVelocity(this.field);
    if (current.x !== 0 || current.z !== 0) {
      this.body.addForce(
        { x: p.currentDrag * (current.x - lin.x), y: 0, z: p.currentDrag * (current.z - lin.z) },
        true,
      );
    }
    const windDir = sampleWindForceDirection(this.field);
    const windStrength = Math.max(0, Math.min(1, this.field.windStrength));
    if ((windDir.x !== 0 || windDir.z !== 0) && windStrength > 0) {
      const force = p.windForce * windStrength;
      const lever = rotate(q, { x: p.length * 0.25, y: p.windLeverY, z: 0 });
      this.appliedWind = force;
      this.body.addForceAtPoint(
        { x: windDir.x * force, y: 0, z: windDir.z * force },
        { x: t.x + lever.x, y: t.y + lever.y, z: t.z + lever.z },
        true,
      );
    } else {
      this.appliedWind = 0;
    }
    this.applyMooring(t, q, lin, ang);
  }

  private applyMooring(t: Vec3, q: Quat, lin: Vec3, ang: Vec3): void {
    const anchor = this.layout.mooringPost;
    // The upstream end of the hull is the end that faces the quay post.
    const offset = rotate(q, { x: -(this.params.length / 2 - 0.15), y: 0, z: 0 });
    const bow = { x: t.x + offset.x, y: t.y + offset.y, z: t.z + offset.z };
    // Horizontal rope: a line this short is dominated by its plan-view span, and
    // modelling it in 2D keeps the tension readable instead of hiding it in the drop.
    const dx = bow.x - anchor.x;
    const dz = bow.z - anchor.z;
    const distance = Math.hypot(dx, dz);
    this.ropeDrawn = distance;
    if (distance <= this.mooring.ropeLength || distance < 1e-6) {
      this.ropeTension = 0;
      return;
    }
    const dir = { x: dx / distance, y: 0, z: dz / distance };
    const vBow = pointVelocity(lin, ang, offset);
    const along = vBow.x * dir.x + vBow.y * dir.y + vBow.z * dir.z;
    const stretch = distance - this.mooring.ropeLength;
    const raw = this.mooring.stiffness * stretch - this.mooring.damping * along;
    const tension = Math.min(this.mooring.maxTension, Math.max(0, raw));
    this.ropeTension = tension;
    this.body.addForceAtPoint(
      { x: -dir.x * tension, y: -dir.y * tension, z: -dir.z * tension },
      bow,
      true,
    );
  }

  reset(): void {
    const start = this.layout.boatStart;
    this.body.setTranslation({ x: start.x, y: start.y, z: start.z }, true);
    this.body.setRotation(yawQuaternion(start.yaw), true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.ropeTension = 0;
    this.submergedPoints = 0;
  }

  getStatus(): BoatStatus {
    const t = this.body.translation();
    const q = this.body.rotation();
    const lin = this.body.linvel();
    const bottom = rotate(q, { x: 0, y: -this.params.hullHeight / 2, z: 0 });
    const surface = sampleWaterHeight(t.x + bottom.x, t.z + bottom.z, this.field);
    const current = sampleCurrentVelocity(this.field);
    return {
      position: { x: t.x, y: t.y, z: t.z },
      draft: surface - (t.y + bottom.y),
      speed: Math.hypot(lin.x, lin.z),
      yaw: yawOf(q),
      roll: rollOf(q),
      ropeTension: this.ropeTension,
      ropeDrawn: this.ropeDrawn,
      submergedPoints: this.submergedPoints,
      windForce: this.appliedWind,
      currentSpeed: Math.hypot(current.x, current.z),
    };
  }

  dispose(): void {
    this.world.removeRigidBody(this.body);
  }
}
