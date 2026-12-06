import { describe, expect, it } from "vitest";
import {
  MAX_YAW_RATE,
  advanceWheelAngle,
  angleDelta,
  normalizeAngle,
  turnHeading,
} from "../../src/simulation/vehicles/vehicle-steering";

describe("heading steering", () => {
  it("keeps a yaw ceiling per second", () => {
    expect(MAX_YAW_RATE).toBe(1.1);
    expect(turnHeading(0, Math.PI / 2, 0.1)).toBeCloseTo(0.11, 6);
    expect(turnHeading(0, Math.PI / 2, 1.5), "long step reaches the target").toBeCloseTo(Math.PI / 2, 6);
  });

  it("rotates by the shortest signed angle", () => {
    expect(angleDelta(0, Math.PI / 2)).toBeCloseTo(Math.PI / 2, 6);
    expect(angleDelta(Math.PI / 2, 0)).toBeCloseTo(-Math.PI / 2, 6);
    const wrapped = angleDelta(-3.1, 3.1);
    expect(Math.abs(wrapped), "wrapped delta stays inside a half turn").toBeLessThanOrEqual(Math.PI + 1e-9);
    expect(Math.cos(wrapped)).toBeCloseTo(Math.cos(6.2), 6);
  });

  it("turns at the rate limit instead of snapping", () => {
    const heading = turnHeading(Math.PI / 2, 0.3, 1);
    expect(heading).toBeCloseTo(Math.PI / 2 - MAX_YAW_RATE, 6);
    expect(turnHeading(Math.PI / 2, 0.3, 10), "long step reaches the target").toBeCloseTo(0.3, 6);
    expect(turnHeading(0.2, 0.2, 0), "no time").toBeCloseTo(0.2, 6);
    expect(turnHeading(0, 1, -1), "negative seconds").toBe(0);
  });

  it("honours a custom yaw rate", () => {
    expect(turnHeading(0, 1, 0.5, 2)).toBeCloseTo(1, 6);
    expect(turnHeading(0, 1, 0.1, 0.5)).toBeCloseTo(0.05, 6);
    expect(turnHeading(0, 1, 0.5, 0)).toBe(0);
  });

  it("normalises angles into one turn", () => {
    expect(normalizeAngle(0.5)).toBeCloseTo(0.5, 6);
    expect(normalizeAngle(Math.PI * 2 + 0.5)).toBeCloseTo(0.5, 6);
    expect(normalizeAngle(-Math.PI * 2 - 0.5)).toBeCloseTo(-0.5, 6);
    expect(Math.abs(normalizeAngle(Math.PI * 7 + 0.25))).toBeLessThanOrEqual(Math.PI + 1e-9);
    expect(normalizeAngle(Math.PI * 2)).toBeCloseTo(0, 6);
  });

  it("does not turn when the target equals the current heading", () => {
    expect(turnHeading(1.2, 1.2, 5)).toBeCloseTo(1.2, 6);
    expect(turnHeading(-1.2, -1.2 + Math.PI * 2, 5)).toBeCloseTo(-1.2, 6);
  });
});

describe("wheel roll", () => {
  it("rolls by distance over radius", () => {
    expect(advanceWheelAngle(0, 1.05, 0.42)).toBeCloseTo(2.5, 6);
    expect(advanceWheelAngle(1, 0, 0.42)).toBeCloseTo(1, 6);
    expect(advanceWheelAngle(0, -1.05, 0.42)).toBeCloseTo(-2.5, 6);
    expect(advanceWheelAngle(0, 1, 0.5).toFixed(3)).toBe("2.000");
  });

  it("keeps the angle when the radius is unusable", () => {
    expect(advanceWheelAngle(2, 10, 0)).toBe(2);
    expect(advanceWheelAngle(2, 10, -0.5)).toBe(2);
    expect(advanceWheelAngle(2, 0, 0)).toBe(2);
  });
});
