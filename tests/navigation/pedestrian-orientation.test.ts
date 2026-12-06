import { describe, expect, it } from "vitest";
import {
  angleDelta,
  clampHeading,
  turnToward,
} from "../../src/simulation/pedestrians/pedestrian-orientation";

const TAU = Math.PI * 2;

function wrap(angle: number): number {
  return ((angle % TAU) + TAU) % TAU;
}

describe("pedestrian orientation", () => {
  it("computes the signed angle to the target", () => {
    expect(angleDelta(0, 0), "same angle").toBe(0);
    expect(angleDelta(0, Math.PI / 2), "quarter turn").toBeCloseTo(Math.PI / 2, 12);
    expect(angleDelta(Math.PI / 2, 0), "quarter turn back").toBeCloseTo(-Math.PI / 2, 12);
    expect(angleDelta(0.3, 1.2), "short arc").toBeCloseTo(0.9, 12);
  });

  it("keeps the delta inside minus pi to pi", () => {
    const pairs: [number, number][] = [
      [0, Math.PI],
      [0, -Math.PI],
      [Math.PI, -Math.PI],
      [0, 3 * Math.PI],
      [5.9, 0.1],
      [-3, 3],
    ];
    for (const [from, to] of pairs) {
      const delta = angleDelta(from, to);
      expect(Math.abs(delta), "range for " + from + " -> " + to).toBeLessThanOrEqual(Math.PI + 1e-12);
      expect(wrap(from + delta), "lands on target for " + from + " -> " + to).toBeCloseTo(wrap(to), 9);
    }
  });

  it("caps a single turn step at rate times seconds", () => {
    const result = turnToward(0, Math.PI, 0.1);
    expect(result, "one step toward pi").toBeCloseTo(0.32, 9);
    expect(Math.abs(angleDelta(0, result)), "step size").toBeLessThanOrEqual(0.32 + 1e-9);
    expect(result, "no instant turn").toBeLessThan(Math.PI / 2);
    const tinyStep = turnToward(0, Math.PI, 0.01);
    expect(Math.abs(angleDelta(0, tinyStep)), "tiny step size").toBeLessThanOrEqual(0.032 + 1e-9);
  });

  it("honours a custom turn rate", () => {
    const fast = turnToward(0, Math.PI, 0.1, 8);
    const slow = turnToward(0, Math.PI, 0.1, 1);
    expect(Math.abs(angleDelta(0, fast)), "fast step").toBeLessThanOrEqual(0.8 + 1e-9);
    expect(Math.abs(angleDelta(0, slow)), "slow step").toBeLessThanOrEqual(0.1 + 1e-9);
    expect(Math.abs(angleDelta(0, fast)), "faster rate turns more").toBeGreaterThan(
      Math.abs(angleDelta(0, slow)),
    );
  });

  it("lands exactly on a target inside the step budget", () => {
    expect(turnToward(0, 0.32, 0.1), "target inside budget").toBe(0.32);
    expect(turnToward(1, 1.1, 0.5), "small delta").toBeCloseTo(1.1, 12);
    expect(turnToward(0, 0, 0.1), "already facing").toBe(0);
  });

  it("converges to the target over repeated steps", () => {
    let heading = 0;
    for (let step = 0; step < 40; step += 1) {
      heading = turnToward(heading, Math.PI, 0.1);
    }
    expect(Math.abs(angleDelta(heading, Math.PI)), "converged heading").toBeLessThan(1e-9);
  });

  it("turns the short way around", () => {
    const result = turnToward(3, -3, 0.05);
    expect(result, "moves past pi instead of backwards").toBeGreaterThan(3);
    expect(Math.abs(angleDelta(3, result)), "step size").toBeLessThanOrEqual(0.16 + 1e-9);
    expect(Math.abs(angleDelta(result, -3)), "distance left").toBeLessThan(0.13);
  });

  it("does not move with zero elapsed time", () => {
    expect(turnToward(1.2, 2.7, 0), "zero seconds").toBe(1.2);
  });

  it("clamps a heading into one turn", () => {
    expect(clampHeading(0), "zero").toBe(0);
    expect(clampHeading(0.5), "inside range").toBeCloseTo(0.5, 12);
    expect(clampHeading(TAU), "full turn").toBe(0);
    expect(clampHeading(TAU + 0.5), "one turn past").toBeCloseTo(0.5, 12);
    expect(clampHeading(-1), "negative").toBeCloseTo(TAU - 1, 12);
    expect(clampHeading(-TAU - 0.5), "negative past a turn").toBeCloseTo(TAU - 0.5, 12);
    for (const value of [-10, -1, 0, 1, 6.2, 7, 100]) {
      const clamped = clampHeading(value);
      expect(clamped, "clamped range for " + value).toBeGreaterThanOrEqual(0);
      expect(clamped, "clamped range for " + value).toBeLessThan(TAU);
      expect(clampHeading(clamped), "clamp is idempotent for " + value).toBeCloseTo(clamped, 12);
    }
  });
});
