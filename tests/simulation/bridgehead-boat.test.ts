import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { BRIDGEHEAD_ENVIRONMENT, BRIDGEHEAD_LAYOUT, BRIDGEHEAD_PHYSICS } from "../../src/simulation/bridgehead-physics/bridgehead-config";
import { initRapier } from "../../src/simulation/bridgehead-physics/physics-runtime";
import { createWaterFieldState, sampleWaterHeight } from "../../src/simulation/bridgehead-physics/wave-field";
import { buildStaticColliders } from "../../src/simulation/bridgehead-physics/static-colliders";
import { RiverBoat } from "../../src/simulation/bridgehead-physics/river-boat";

const STEP = BRIDGEHEAD_PHYSICS.fixedStep;

interface Rig {
  world: RAPIER.World;
  boat: RiverBoat;
  field: ReturnType<typeof createWaterFieldState>;
  step: (seconds: number) => void;
  meanTension: (seconds: number) => number;
  dispose: () => void;
}

function makeRig(): Rig {
  const world = new RAPIER.World({ x: 0, y: BRIDGEHEAD_PHYSICS.gravityY, z: 0 });
  world.timestep = STEP;
  const statics = buildStaticColliders(world, BRIDGEHEAD_LAYOUT);
  const field = createWaterFieldState();
  const boat = new RiverBoat(world, field);
  const step = (seconds: number): void => {
    const count = Math.round(seconds / STEP);
    for (let i = 0; i < count; i += 1) {
      field.time += STEP;
      boat.step(STEP);
      world.step();
    }
  };
  const meanTension = (seconds: number): number => {
    const count = Math.round(seconds / STEP);
    let sum = 0;
    for (let i = 0; i < count; i += 1) {
      step(STEP);
      sum += boat.getStatus().ropeTension;
    }
    return sum / count;
  };
  const dispose = (): void => {
    boat.dispose();
    statics.dispose();
    world.free();
  };
  return { world, boat, field, step, meanTension, dispose };
}

function calmRig(): Rig {
  const rig = makeRig();
  rig.field.windEnabled = false;
  rig.field.windStrength = 0;
  return rig;
}

beforeAll(async () => {
  await initRapier();
});

describe("barge buoyancy", () => {
  it("settles at the target draft on four sample points", () => {
    const rig = calmRig();
    rig.step(8);
    let surfaceSum = 0;
    let ySum = 0;
    let points = 0;
    for (let i = 0; i < 120; i += 1) {
      const t = rig.boat.body.translation();
      surfaceSum += sampleWaterHeight(t.x, t.z, rig.field);
      ySum += t.y;
      points += rig.boat.getStatus().submergedPoints;
      rig.step(STEP);
    }
    const meanSurface = surfaceSum / 120;
    const meanY = ySum / 120;
    const draft = meanSurface - (meanY - BRIDGEHEAD_PHYSICS.boat.hullHeight / 2);
    expect(points / 120).toBeCloseTo(4, 5);
    expect(draft).toBeGreaterThan(0.13);
    expect(draft).toBeLessThan(0.23);
    rig.dispose();
  });

  it("keeps all four corners wet while the wave field oscillates", () => {
    const rig = calmRig();
    let minDraft = Number.POSITIVE_INFINITY;
    let maxDraft = 0;
    for (let i = 0; i < 900; i += 1) {
      rig.step(STEP);
      const status = rig.boat.getStatus();
      minDraft = Math.min(minDraft, status.draft);
      maxDraft = Math.max(maxDraft, status.draft);
      expect(status.submergedPoints).toBe(4);
    }
    expect(minDraft).toBeGreaterThan(0.02);
    expect(maxDraft).toBeLessThan(0.4);
    rig.dispose();
  });

  it("loads the mooring rope from the current and lets go when the river stops", () => {
    const rig = calmRig();
    rig.step(8);
    const pulling = rig.meanTension(10);
    expect(pulling).toBeGreaterThan(40);
    expect(pulling).toBeLessThan(400);
    rig.field.flowSpeed = 0;
    rig.step(6);
    const slack = rig.meanTension(10);
    expect(slack).toBeLessThan(pulling * 0.35);
    rig.dispose();
  });

  it("carries a heavier rope load when the breeze is on", () => {
    const calm = calmRig();
    calm.step(8);
    const calmTension = calm.meanTension(10);
    calm.dispose();
    const breezy = makeRig();
    breezy.step(8);
    const breezyStatus = breezy.boat.getStatus();
    const breezyTension = breezy.meanTension(10);
    expect(breezyStatus.windForce).toBeCloseTo(BRIDGEHEAD_PHYSICS.boat.windForce * BRIDGEHEAD_ENVIRONMENT.windStrength, 1);
    expect(breezyTension - calmTension).toBeGreaterThan(25);
    breezy.dispose();
  });

  it("returns to the spawn pose on reset", () => {
    const rig = makeRig();
    rig.step(6);
    rig.boat.reset();
    const status = rig.boat.getStatus();
    expect(status.position.x).toBeCloseTo(BRIDGEHEAD_LAYOUT.boatStart.x, 2);
    expect(status.position.z).toBeCloseTo(BRIDGEHEAD_LAYOUT.boatStart.z, 2);
    expect(status.ropeTension).toBe(0);
    rig.dispose();
  });
});