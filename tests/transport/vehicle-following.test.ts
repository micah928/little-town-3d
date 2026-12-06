import { describe, expect, it } from "vitest";
import { FOLLOW_GAP_BASE, gapAheadOf, reserveSpace } from "../../src/simulation/vehicles/vehicle-following";
import type { VehicleFrame } from "../../src/simulation/vehicles/vehicle-types";
import { VEHICLE_LENGTH, VEHICLE_WIDTH, type VehicleType } from "../../src/world/transport/transport-types";

function frame(id: string, x: number, z: number, heading: number, type: VehicleType = "hand_cart"): VehicleFrame {
  return {
    entity: {
      id,
      type,
      position: { x, y: 0, z },
      rotation: heading,
      width: VEHICLE_WIDTH[type],
      length: VEHICLE_LENGTH[type],
      height: 1,
      speed: 0,
      maxSpeed: 1.5,
      capacity: 10,
      currentLoad: 0,
      movementState: "moving",
    },
    route: null,
    travelledDistance: 0,
    wheelAngle: 0,
    crewIds: [],
    taskId: null,
    blockedReason: null,
    waitingSince: null,
    speedCap: 1.5,
  };
}

describe("vehicle following distance", () => {
  it("reports the clear-air gap in front", () => {
    expect(FOLLOW_GAP_BASE).toBe(2.2);
    const subject = frame("a", 0, 0, 0);
    const ahead = frame("b", 0, 10, 0);
    expect(gapAheadOf(subject, [ahead])).toBeCloseTo(7.9, 6);
    expect(gapAheadOf(subject, [frame("c", 0, 3, 0)]), "closer wins").toBeCloseTo(0.9, 6);
  });

  it("ignores traffic behind, beside and out of reach", () => {
    const subject = frame("a", 0, 0, 0);
    expect(gapAheadOf(subject, [frame("behind", 0, -5, 0)])).toBe(Number.POSITIVE_INFINITY);
    expect(gapAheadOf(subject, [frame("left", 5, 5, 0)])).toBe(Number.POSITIVE_INFINITY);
    expect(gapAheadOf(subject, [frame("far", 0, 30, 0)])).toBe(Number.POSITIVE_INFINITY);
    expect(gapAheadOf(subject, [frame("far", 0, 30, 0)], 40)).toBeCloseTo(27.9, 6);
  });

  it("uses the pair of body lengths, not the id order", () => {
    const subject = frame("a", 0, 0, 0, "ox_cart");
    const ahead = frame("b", 0, 20, 0, "wheelbarrow");
    expect(gapAheadOf(subject, [ahead], 40)).toBeCloseTo(
      20 - (VEHICLE_LENGTH.ox_cart + VEHICLE_LENGTH.wheelbarrow) * 0.5,
      6,
    );
  });

  it("measures along the heading, so a rotated lane works", () => {
    const subject = frame("a", 0, 0, Math.PI / 2);
    const ahead = frame("b", 10, 0, Math.PI / 2);
    expect(gapAheadOf(subject, [ahead])).toBeCloseTo(10 - 2.1, 6);
    expect(gapAheadOf(subject, [frame("b", -10, 0, Math.PI / 2)])).toBe(Number.POSITIVE_INFINITY);
  });

  it("never reports a positive gap for overlapping bodies", () => {
    const subject = frame("a", 0, 0, 0);
    expect(gapAheadOf(subject, [frame("b", 0, 0.5, 0)])).toBeLessThan(0);
  });
});

describe("reserve space", () => {
  const subject = frame("a", 0, 0, 0);

  it("detects an obstacle in the swept corridor", () => {
    const horizon = 10;
    const onPath = { x: 0, z: 6.67, radius: 0.8 };
    expect(reserveSpace(subject, horizon, [onPath])).toBe(true);
    expect(reserveSpace(subject, horizon, [{ x: 6, z: 6.67, radius: 0.8 }])).toBe(false);
    expect(reserveSpace(subject, horizon, [{ x: 0, z: 20, radius: 0.8 }])).toBe(false);
  });

  it("returns false when nothing is occupied", () => {
    expect(reserveSpace(subject, 12, [])).toBe(false);
    expect(reserveSpace(subject, 0, [{ x: 0, z: 5, radius: 2 }])).toBe(false);
  });
});
