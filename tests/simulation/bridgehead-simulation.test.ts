import { describe, expect, it } from "vitest";
import { BridgeheadSimulation } from "../../src/simulation/bridgehead-physics/bridgehead-simulation";

const STEP = 1 / 60;

function stepFor(sim: BridgeheadSimulation, seconds: number): void {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) sim.update(STEP);
}

describe("bridgehead simulation root", () => {
  it("wires one world with the fixed step and the documented environment", async () => {
    const sim = await BridgeheadSimulation.create();
    const status = sim.getStatus();
    expect(status.fixedStep).toBeCloseTo(1 / 60, 6);
    expect(status.bodyCount).toBeGreaterThan(0);
    expect(status.colliderCount).toBeGreaterThan(30);
    expect(status.water.flowSpeed).toBeCloseTo(0.42, 6);
    expect(status.water.flowDirX).toBeCloseTo(1, 6);
    expect(status.water.windEnabled).toBe(true);
    expect(status.water.windStrength).toBeCloseTo(0.25, 6);
    stepFor(sim, 1);
    expect(sim.getStatus().stepCount).toBe(60);
    sim.dispose();
  });

  it("keeps the world size and joint count stable across ten resets", async () => {
    const sim = await BridgeheadSimulation.create();
    stepFor(sim, 1);
    const bodies = sim.getStatus().bodyCount;
    const colliders = sim.getStatus().colliderCount;
    for (let cycle = 0; cycle < 10; cycle += 1) {
      sim.reset();
      // The release must be immediate, and nothing may be spawned twice.
      expect(sim.getStatus().cargo.jointCount).toBe(0);
      stepFor(sim, 2);
      const status = sim.getStatus();
      expect(status.cargo.jointCount).toBeLessThanOrEqual(2);
      expect(sim.runtime.world.impulseJoints.len()).toBeLessThanOrEqual(2);
      expect(status.cargo.phase).not.toBe("waiting");
      expect(status.bodyCount).toBe(bodies);
      expect(status.colliderCount).toBe(colliders);
    }
    sim.dispose();
  });

  it("freezes the step counter while paused and after dispose", async () => {
    const sim = await BridgeheadSimulation.create();
    stepFor(sim, 0.5);
    const running = sim.getStatus();
    sim.setPaused(true);
    const beforePause = running.stepCount;
    stepFor(sim, 1);
    expect(sim.getStatus().stepCount).toBe(beforePause);
    sim.setPaused(false);
    stepFor(sim, 0.5);
    expect(sim.getStatus().stepCount).toBeGreaterThan(beforePause);
    const beforeDispose = sim.getStatus().stepCount;
    sim.dispose();
    stepFor(sim, 1);
    expect(sim.getStatus().stepCount).toBe(beforeDispose);
    expect(sim.getStatus().bodyCount).toBe(0);
  });

  it("routes wind and current switches into the boat status", async () => {
    const sim = await BridgeheadSimulation.create();
    stepFor(sim, 2);
    expect(sim.getStatus().boat.windForce).toBeGreaterThan(0);
    const windOff = sim.toggleWind();
    expect(windOff).toBe(false);
    stepFor(sim, 0.5);
    const off = sim.getStatus();
    expect(off.water.windStrength).toBe(0);
    expect(off.boat.windForce).toBe(0);
    // Switching the wind back on must restore a usable strength, not leave it at zero.
    expect(sim.toggleWind()).toBe(true);
    const restored = sim.getStatus();
    expect(restored.water.windStrength).toBeGreaterThan(0);
    expect(restored.water.windStrength).toBeCloseTo(0.25, 6);
    sim.setWind(0, 1, 0.5);
    const on = sim.getStatus();
    expect(on.water.windEnabled).toBe(true);
    expect(on.water.windDirZ).toBeCloseTo(1, 6);
    expect(on.water.windDirX).toBeCloseTo(0, 6);
    sim.setWaterCurrent(-1, 0, 0.8);
    stepFor(sim, 0.5);
    const current = sim.getStatus();
    expect(current.water.currentX).toBeCloseTo(-0.8, 6);
    expect(current.water.currentZ).toBeCloseTo(0, 6);
    sim.setWaterCurrent(0, 0, 0);
    expect(Math.abs(sim.getStatus().water.currentX)).toBe(0);
    sim.dispose();
  });

  it("never produces NaN poses or a runaway barge over ten seconds", async () => {
    const sim = await BridgeheadSimulation.create();
    stepFor(sim, 10);
    const status = sim.getStatus();
    const values = [
      status.boat.position.x, status.boat.position.y, status.boat.position.z,
      status.boat.draft, status.boat.speed, status.boat.yaw, status.boat.roll,
      status.cargo.crate.x, status.cargo.crate.y, status.cargo.crate.z,
    ];
    for (const value of values) expect(Number.isFinite(value)).toBe(true);
    expect(status.boat.position.y).toBeGreaterThan(-0.4);
    expect(status.boat.position.y).toBeLessThan(1.2);
    expect(status.boat.submergedPoints).toBe(4);
    for (const porter of status.cargo.porters) {
      expect(Number.isFinite(porter.x)).toBe(true);
      expect(porter.y).toBeGreaterThan(0.5);
    }
    sim.dispose();
  });

  it("speeds the crew up when the panel asks for it", async () => {
    const sim = await BridgeheadSimulation.create();
    sim.setCarrySpeedScale(2);
    stepFor(sim, 8);
    const fast = sim.getStatus().cargo;
    sim.dispose();
    const slow = await BridgeheadSimulation.create();
    slow.setCarrySpeedScale(0.5);
    stepFor(slow, 8);
    const slowCargo = slow.getStatus().cargo;
    expect(fast.waypoint).toBeGreaterThan(slowCargo.waypoint);
    slow.dispose();
  });
});
