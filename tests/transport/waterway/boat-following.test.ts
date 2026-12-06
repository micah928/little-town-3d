import { describe, expect, it } from "vitest";
import { boatPreset } from "../../../src/world/boats/boat-presets";
import type { BoatEntity, BoatFrame } from "../../../src/simulation/boats/boat-types";
import { inLaneAhead, type BoatAgentLike } from "../../../src/simulation/boats/boat-following";
import type { BoatType } from "../../../src/world/boats/boat-presets";

function boat(id: string, x: number, z: number, heading: number, type: BoatType = "caochuan"): BoatFrame {
  const preset = boatPreset(type);
  const entity: BoatEntity = {
    id,
    type,
    position: { x, y: 0, z },
    heading,
    length: preset.length,
    width: preset.width,
    draft: preset.draft,
    mastHeight: preset.mastHeight,
    currentSpeed: 0,
    maxSpeed: preset.speed,
    cargoCapacity: preset.capacity,
    currentCargo: 0,
    navigationState: "sailing",
  };
  return {
    entity,
    preset,
    route: null,
    travelledDistance: 0,
    homeSlotId: null,
    targetSlotId: null,
    taskId: null,
    blockedReason: null,
    waitingForBridge: null,
    bridgePassed: [],
    mast: { state: "raised", extension: 1, height: preset.mastHeight },
  };
}

function asAgent(frame: BoatFrame): BoatAgentLike {
  return { frame };
}

describe("boats in the same lane", () => {
  it("measures the clear gap to the hull ahead", () => {
    const subject = asAgent(boat("a", 0, 0, 0));
    const ahead = boat("b", 0, 20, 0);
    expect(inLaneAhead(subject, [ahead])).toBeCloseTo(20 - (18 + 18) / 2, 6);
    expect(inLaneAhead(subject, [boat("c", 0, 12, 0)]), "closer wins").toBeCloseTo(12 - 18, 6);
    expect(inLaneAhead(subject, [boat("far", 0, 40, 0)], 60)).toBeCloseTo(40 - 18, 6);
  });

  it("ignores boats behind, wide of the lane or beyond reach", () => {
    const subject = asAgent(boat("a", 0, 0, 0));
    expect(inLaneAhead(subject, [boat("behind", 0, -40, 0)])).toBe(Number.POSITIVE_INFINITY);
    expect(inLaneAhead(subject, [boat("side", 12, 30, 0)])).toBe(Number.POSITIVE_INFINITY);
    expect(inLaneAhead(subject, [boat("far", 0, 80, 0)])).toBe(Number.POSITIVE_INFINITY);
    expect(inLaneAhead(subject, [boat("far", 0, 80, 0)], 120)).toBeCloseTo(80 - 18, 6);
  });

  it("uses the widest hull for the lateral allowance", () => {
    const subject = asAgent(boat("a", 0, 0, 0, "fishing"));
    const wide = boat("b", 3.5, 20, 0, "freighter");
    expect(inLaneAhead(subject, [wide])).toBeCloseTo(Math.hypot(3.5, 20) - (6 + 14) / 2, 6);
    expect(inLaneAhead(subject, [boat("c", 3.5, 20, 0, "fishing")]), "two narrow hulls do not see each other").toBe(
      Number.POSITIVE_INFINITY,
    );
  });

  it("respects the direction of travel", () => {
    const subject = asAgent(boat("a", 0, 0, Math.PI / 2));
    expect(inLaneAhead(subject, [boat("b", 20, 0, Math.PI / 2)])).toBeCloseTo(20 - 18, 6);
    expect(inLaneAhead(subject, [boat("c", -20, 0, Math.PI / 2)])).toBe(Number.POSITIVE_INFINITY);
  });

  it("reports a negative gap for overlapping hulls", () => {
    const subject = asAgent(boat("a", 0, 0, 0));
    expect(inLaneAhead(subject, [boat("b", 0, 1, 0)])).toBeLessThan(0);
  });

  it("is empty when nobody else is on the water", () => {
    expect(inLaneAhead(asAgent(boat("a", 0, 0, 0)), [])).toBe(Number.POSITIVE_INFINITY);
  });
});
