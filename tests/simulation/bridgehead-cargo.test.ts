import { beforeAll, describe, expect, it } from "vitest";
import { BRIDGEHEAD_LAYOUT, BRIDGEHEAD_PHYSICS } from "../../src/simulation/bridgehead-physics/bridgehead-config";
import { CargoCarry } from "../../src/simulation/bridgehead-physics/cargo-carry";
import { initRapier, PhysicsRuntime } from "../../src/simulation/bridgehead-physics/physics-runtime";
import { buildStaticColliders } from "../../src/simulation/bridgehead-physics/static-colliders";

interface Fixture {
  readonly runtime: PhysicsRuntime;
  readonly cargo: CargoCarry;
  dispose(): void;
}

function createFixture(): Fixture {
  const runtime = new PhysicsRuntime();
  const statics = buildStaticColliders(runtime.world);
  const cargo = new CargoCarry(runtime.world);
  runtime.onBeforeStep = (dt) => cargo.step(dt);
  return {
    runtime,
    cargo,
    dispose(): void {
      cargo.dispose();
      statics.dispose();
      runtime.dispose();
    },
  };
}

function run(runtime: PhysicsRuntime, seconds: number, until?: () => boolean): number {
  const dt = runtime.fixedStep;
  const steps = Math.round(seconds / dt);
  let elapsed = 0;
  for (let i = 0; i < steps; i += 1) {
    runtime.advance(dt);
    elapsed += dt;
    if (until?.()) break;
  }
  return elapsed;
}

const CARRY_Y = BRIDGEHEAD_LAYOUT.groundTopY + BRIDGEHEAD_PHYSICS.worker.carryHeight;
const DECK_REST_Y = BRIDGEHEAD_LAYOUT.pier.deckTopY + BRIDGEHEAD_PHYSICS.crate.height / 2;

describe("bridgehead two-porter cargo carry", () => {
  beforeAll(async () => {
    await initRapier();
  });

  it("locks two fixed joints once both porters stand at the crate", () => {
    const fixture = createFixture();
    try {
      const statusBefore = fixture.cargo.getStatus();
      expect(statusBefore.carried).toBe(false);
      expect(statusBefore.crate.y).toBeCloseTo(CARRY_Y, 1);
      run(fixture.runtime, 4);
      const status = fixture.cargo.getStatus();
      expect(status.carried).toBe(true);
      expect(status.jointCount).toBe(2);
      expect(status.phase).toBe("carrying");
      expect(status.strain).toBeLessThan(0.05);
    } finally {
      fixture.dispose();
    }
  });

  it("tows the crate by joint force to the pier and settles it on the deck", () => {
    const fixture = createFixture();
    try {
      run(fixture.runtime, 4);
      const attachedAt = fixture.cargo.getStatus().crate.z;
      const elapsed = run(fixture.runtime, 30, () => fixture.cargo.getStatus().phase === "delivered");
      const status = fixture.cargo.getStatus();
      expect(status.phase).toBe("delivered");
      expect(status.deliveries).toBe(1);
      expect(status.carried).toBe(false);
      expect(elapsed).toBeGreaterThan(4);
      expect(status.crate.z - attachedAt).toBeGreaterThan(12);
      expect(status.crate.y).toBeCloseTo(DECK_REST_Y, 1);
      expect(status.dropError).toBeLessThan(0.5);
    } finally {
      fixture.dispose();
    }
  });

  it("breaks the carry and drops the crate when the porters split apart", () => {
    const fixture = createFixture();
    try {
      run(fixture.runtime, 4);
      expect(fixture.cargo.getStatus().carried).toBe(true);
      const porter = fixture.cargo.porterBodies[0];
      const at = porter.translation();
      porter.setTranslation({ x: at.x - 3, y: at.y, z: at.z }, true);
      porter.setNextKinematicTranslation({ x: at.x - 3, y: at.y, z: at.z });
      run(fixture.runtime, 0.5);
      const broken = fixture.cargo.getStatus();
      expect(broken.phase).toBe("dropped");
      expect(broken.carried).toBe(false);
      expect(broken.jointCount).toBe(0);
      expect(broken.drops).toBe(1);
      run(fixture.runtime, 2);
      expect(fixture.cargo.getStatus().crate.y).toBeLessThan(CARRY_Y - 0.2);
    } finally {
      fixture.dispose();
    }
  });

  it("reset returns the crate to the bench and the porters to their spawn", () => {
    const fixture = createFixture();
    try {
      run(fixture.runtime, 4);
      run(fixture.runtime, 30, () => fixture.cargo.getStatus().phase === "delivered");
      fixture.cargo.reset();
      run(fixture.runtime, 0.2);
      const status = fixture.cargo.getStatus();
      expect(status.phase).toBe("approach");
      expect(status.carried).toBe(false);
      expect(status.crate.x).toBeCloseTo(BRIDGEHEAD_LAYOUT.cargoStart.x, 2);
      expect(status.crate.z).toBeCloseTo(BRIDGEHEAD_LAYOUT.cargoStart.z, 2);
      expect(status.crate.y).toBeCloseTo(CARRY_Y, 2);
      expect(status.porters[0].z).toBeLessThan(BRIDGEHEAD_LAYOUT.cargoStart.z - 0.6);
      expect(status.deliveries).toBe(1);
    } finally {
      fixture.dispose();
    }
  });
});
