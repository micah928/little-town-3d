import { describe, expect, it } from "vitest";
import { BoatAgent } from "../../../src/simulation/boats/boat-agent";
import { angleDelta } from "../../../src/simulation/vehicles/vehicle-steering";
import { boatPreset } from "../../../src/world/boats/boat-presets";
import { generateTown } from "../../../src/world/generation";
import { buildWaterwayNetwork } from "../../../src/world/waterway/waterway-generator";

const town = generateTown({
  config: { seed: "little-town-001", width: 240, depth: 200, stylePreset: "northern-song-bianjing" },
});
const network = buildWaterwayNetwork(town).network;
const slot = network.slots.find((entry) => entry.allowedBoatTypes.includes("caochuan"))!;
const preset = boatPreset("caochuan");
const published = slot.berth.approachDirection;
const publishedLength = Math.hypot(published.x, published.z);
const approach = { x: published.x / publishedLength, z: published.z / publishedLength };
const lateralAxis = { x: -approach.z, z: approach.x };

function spawn(x: number, z: number, heading: number): BoatAgent {
  return new BoatAgent("bt-berth", preset, slot.id, { x, y: 0, z }, heading);
}

function spawnAlong(back: number, headingOffset: number): BoatAgent {
  return spawn(slot.position.x - approach.x * back, slot.position.z - approach.z * back, slot.heading + headingOffset);
}

function distanceToBerth(agent: BoatAgent): number {
  return Math.hypot(slot.position.x - agent.frame.entity.position.x, slot.position.z - agent.frame.entity.position.z);
}

function moor(agent: BoatAgent, seconds = 1): number {
  let calls = 0;
  while (calls < 200 && !agent.berth(slot.position, slot.heading, seconds, approach)) calls += 1;
  expect(calls, "the manoeuvre converges").toBeLessThan(200);
  return calls;
}

describe("progressive berthing", () => {
  it("moves one bounded step instead of snapping onto the berth", () => {
    const agent = spawnAlong(2, 0);
    const start = { ...agent.frame.entity.position };
    expect(agent.berth(slot.position, slot.heading, 1, approach)).toBe(false);
    const moved = Math.hypot(agent.frame.entity.position.x - start.x, agent.frame.entity.position.z - start.z);
    expect(moved, "one call creeps forward").toBeGreaterThan(0);
    expect(moved, "one call never jumps").toBeLessThanOrEqual(0.6 + 1e-9);
    expect(distanceToBerth(agent), "still short of the berth").toBeGreaterThan(0.05);
  });

  it("converges on the berth position and heading", () => {
    const agent = spawnAlong(2, 0.8);
    moor(agent);
    expect(distanceToBerth(agent)).toBeLessThanOrEqual(0.05);
    expect(Math.abs(angleDelta(agent.frame.entity.heading, slot.heading))).toBeLessThanOrEqual(0.03);
    expect(agent.frame.entity.position.x).toBeCloseTo(slot.position.x, 6);
    expect(agent.frame.entity.position.z).toBeCloseTo(slot.position.z, 6);
    expect(agent.state).toBe("docking");
  });

  it("swings onto the berth heading before it moves", () => {
    const agent = spawnAlong(2, 1);
    const start = { ...agent.frame.entity.position };
    expect(agent.berth(slot.position, slot.heading, 0.1, approach)).toBe(false);
    expect(agent.frame.entity.position.x, "holds position while it swings").toBe(start.x);
    expect(agent.frame.entity.position.z, "holds position while it swings").toBe(start.z);
    const turned = Math.abs(angleDelta(slot.heading + 1, agent.frame.entity.heading));
    expect(turned, "yaw is capped at 1.2 rad/s").toBeLessThanOrEqual(1.2 * 0.1 + 1e-9);
    expect(turned, "but it does turn").toBeGreaterThan(0);
  });

  it("slides the last metres along the approach direction", () => {
    const agent = spawnAlong(3, 0);
    for (let step = 0; step < 3; step += 1) {
      const before = { ...agent.frame.entity.position };
      expect(agent.berth(slot.position, slot.heading, 1, approach)).toBe(false);
      const dx = agent.frame.entity.position.x - before.x;
      const dz = agent.frame.entity.position.z - before.z;
      const length = Math.hypot(dx, dz);
      expect(length, "step " + step + " stays bounded").toBeLessThanOrEqual(0.6 + 1e-9);
      expect((dx * approach.x + dz * approach.z) / length, "step " + step + " runs along the berth axis").toBeCloseTo(1, 6);
    }
  });

  it("steers back onto the berth line when it arrives off axis", () => {
    const agent = spawn(
      slot.position.x - approach.x * 3 + lateralAxis.x * 1.5,
      slot.position.z - approach.z * 3 + lateralAxis.z * 1.5,
      slot.heading,
    );
    moor(agent);
    expect(distanceToBerth(agent)).toBeLessThanOrEqual(0.05);
    expect(Math.abs(angleDelta(agent.frame.entity.heading, slot.heading))).toBeLessThanOrEqual(0.03);
  });

  it("approaches a distant berth in repeated bounded steps", () => {
    const agent = spawnAlong(12, 0);
    expect(agent.berth(slot.position, slot.heading, 1, approach)).toBe(false);
    expect(distanceToBerth(agent)).toBeGreaterThan(11);
    expect(distanceToBerth(agent)).toBeLessThan(12);
  });

  it("still berths with the two-argument call", () => {
    const agent = spawnAlong(2, 0.4);
    let calls = 0;
    while (calls < 200 && !agent.berth(slot.position, slot.heading)) calls += 1;
    expect(calls).toBeLessThan(200);
    expect(distanceToBerth(agent)).toBeLessThanOrEqual(0.05);
  });
});
