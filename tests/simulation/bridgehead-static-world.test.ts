import { afterAll, beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import type { KinematicCharacterController, RigidBody, World } from "@dimforge/rapier3d-compat";
import { BRIDGEHEAD_LAYOUT, BRIDGEHEAD_PHYSICS } from "../../src/simulation/bridgehead-physics/bridgehead-config";
import { initRapier, PhysicsRuntime } from "../../src/simulation/bridgehead-physics/physics-runtime";
import { buildStaticColliders, planStaticBoxes } from "../../src/simulation/bridgehead-physics/static-colliders";

interface Fixture {
  readonly runtime: PhysicsRuntime;
  readonly colliderCount: number;
  dispose(): void;
}

function createFixture(): Fixture {
  const runtime = new PhysicsRuntime();
  const statics = buildStaticColliders(runtime.world);
  return {
    runtime,
    colliderCount: statics.colliderCount,
    dispose(): void {
      statics.dispose();
      runtime.dispose();
    },
  };
}

function settle(runtime: PhysicsRuntime, seconds: number): void {
  const steps = Math.round(seconds / runtime.fixedStep);
  for (let i = 0; i < steps; i += 1) runtime.advance(runtime.fixedStep);
}

function spawnCrate(world: World, x: number, y: number, z: number): RigidBody {
  const crate = BRIDGEHEAD_PHYSICS.crate;
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y, z)
      .setLinearDamping(crate.linearDamping)
      .setAngularDamping(crate.angularDamping),
  );
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(crate.width / 2, crate.height / 2, crate.depth / 2)
      .setMass(crate.mass)
      .setFriction(crate.friction)
      .setRestitution(crate.restitution),
    body,
  );
  return body;
}

interface Walker {
  readonly body: RigidBody;
  readonly controller: KinematicCharacterController;
  readonly collider: RAPIER.Collider;
}

function spawnWalker(world: World, x: number, y: number, z: number): Walker {
  const worker = BRIDGEHEAD_PHYSICS.worker;
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z),
  );
  const collider = world.createCollider(
    RAPIER.ColliderDesc.capsule(worker.halfHeight, worker.radius),
    body,
  );
  const controller = world.createCharacterController(worker.kccOffset);
  controller.setUp({ x: 0, y: 1, z: 0 });
  controller.setApplyImpulsesToDynamicBodies(true);
  controller.enableAutostep(worker.autostepMaxHeight, worker.autostepMinWidth, true);
  controller.enableSnapToGround(worker.snapToGround);
  controller.setMaxSlopeClimbAngle((worker.maxSlopeClimbDeg * Math.PI) / 180);
  controller.setMinSlopeSlideAngle((worker.minSlopeSlideDeg * Math.PI) / 180);
  return { body, controller, collider };
}

function walk(walker: Walker, runtime: PhysicsRuntime, dirX: number, dirZ: number, seconds: number): void {
  const dt = runtime.fixedStep;
  const speed = BRIDGEHEAD_PHYSICS.worker.speed;
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i += 1) {
    walker.controller.computeColliderMovement(walker.collider, {
      x: dirX * speed * dt,
      y: -0.5 * dt,
      z: dirZ * speed * dt,
    });
    const move = walker.controller.computedMovement();
    const at = walker.body.translation();
    walker.body.setNextKinematicTranslation({
      x: at.x + move.x,
      y: at.y + move.y,
      z: at.z + move.z,
    });
    runtime.advance(dt);
  }
}

const GROUND_TOP = BRIDGEHEAD_LAYOUT.groundTopY;
const CRATE_HALF = BRIDGEHEAD_PHYSICS.crate.height / 2;
const WORKER_CENTER = GROUND_TOP + BRIDGEHEAD_PHYSICS.worker.halfHeight + BRIDGEHEAD_PHYSICS.worker.radius;

describe("bridgehead static world", () => {
  beforeAll(async () => {
    await initRapier();
  });

  let shared: Fixture | null = null;
  afterAll(() => {
    shared?.dispose();
    shared = null;
  });

  it("builds the quay, river bed, pier and posts as colliders", () => {
    const fixture = createFixture();
    shared = fixture;
    const boxes = planStaticBoxes(BRIDGEHEAD_LAYOUT);
    expect(boxes.length).toBeGreaterThan(15);
    expect(fixture.colliderCount).toBe(boxes.length + 4 + 2);
  });

  it("rests a crate on the pier deck and on the quay", () => {
    const fixture = createFixture();
    try {
      const onPier = spawnCrate(fixture.runtime.world, 11.6, 3, 10.5);
      const onQuay = spawnCrate(fixture.runtime.world, 0, 3, -2);
      settle(fixture.runtime, 3);
      expect(onPier.translation().y).toBeCloseTo(BRIDGEHEAD_LAYOUT.pier.deckTopY + CRATE_HALF, 1);
      expect(onQuay.translation().y).toBeCloseTo(GROUND_TOP + CRATE_HALF, 1);
    } finally {
      fixture.dispose();
    }
  });

  it("lets an unsupported crate fall through the water to the river bed", () => {
    const fixture = createFixture();
    try {
      const crate = spawnCrate(fixture.runtime.world, 16, 3, 18);
      expect(crate.translation().y).toBeGreaterThan(1);
      settle(fixture.runtime, 4);
      expect(crate.translation().y).toBeCloseTo(BRIDGEHEAD_LAYOUT.riverbedTopY + CRATE_HALF, 1);
    } finally {
      fixture.dispose();
    }
  });

  it("walks a character from the shop street onto the pier deck", () => {
    const fixture = createFixture();
    try {
      const walker = spawnWalker(fixture.runtime.world, 11.6, WORKER_CENTER, -6);
      walk(walker, fixture.runtime, 0, 1, 6);
      const at = walker.body.translation();
      expect(at.z).toBeGreaterThan(7.5);
      expect(at.y).toBeGreaterThan(BRIDGEHEAD_LAYOUT.pier.deckTopY + 0.5);
    } finally {
      fixture.dispose();
    }
  });

  it("keeps the walker on the quay instead of letting it drop into the river", () => {
    const fixture = createFixture();
    try {
      const walker = spawnWalker(fixture.runtime.world, 0, WORKER_CENTER, -2);
      walk(walker, fixture.runtime, 0, 1, 6);
      const at = walker.body.translation();
      expect(at.z).toBeLessThan(BRIDGEHEAD_LAYOUT.groundMaxZ + 0.4);
      expect(at.y).toBeGreaterThan(GROUND_TOP + 0.5);
    } finally {
      fixture.dispose();
    }
  });

  it("stops the walker at the shop facade instead of passing through", () => {
    const fixture = createFixture();
    try {
      const walker = spawnWalker(fixture.runtime.world, 14, WORKER_CENTER, -6);
      walk(walker, fixture.runtime, 0, -1, 4);
      const at = walker.body.translation();
      expect(at.z).toBeGreaterThan(BRIDGEHEAD_LAYOUT.shops[0].maxZ - 0.4);
    } finally {
      fixture.dispose();
    }
  });

  it("clamps frame deltas and freezes the clock while paused", () => {
    const fixture = createFixture();
    try {
      const report = fixture.runtime.advance(10);
      expect(report.subSteps).toBeLessThanOrEqual(BRIDGEHEAD_PHYSICS.maxSubSteps);
      expect(fixture.runtime.clampedFrames).toBeGreaterThanOrEqual(1);
      fixture.runtime.paused = true;
      const frozen = fixture.runtime.stepCount;
      settle(fixture.runtime, 0.5);
      expect(fixture.runtime.stepCount).toBe(frozen);
    } finally {
      fixture.dispose();
    }
  });
});