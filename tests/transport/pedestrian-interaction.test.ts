import { describe, expect, it } from "vitest";
import type { PedestrianSource, PedestrianTransform } from "../../src/simulation/pedestrians/pedestrian-types";
import {
  countPedestrians,
  vehicleYieldFactor,
} from "../../src/simulation/traffic/pedestrian-vehicle-interaction";

function walker(x: number, z: number): PedestrianTransform {
  return {
    residentId: "r-" + x + "-" + z,
    position: { x, y: 0, z },
    rotation: 0,
    velocity: 0,
    walking: true,
    animationPhase: 0,
    movementState: "walking",
    characterPreset: "resident",
  };
}

function sourceOf(transforms: PedestrianTransform[]): PedestrianSource {
  return { transforms: () => transforms } as unknown as PedestrianSource;
}

describe("pedestrians near a vehicle", () => {
  it("counts nothing without a pedestrian source", () => {
    expect(countPedestrians(null, 0, 0, 5)).toBe(0);
  });

  it("counts walkers inside the radius only", () => {
    const source = sourceOf([walker(0, 0), walker(2, 0), walker(4.9, 0), walker(5.1, 0), walker(-3, 0)]);
    expect(countPedestrians(source, 0, 0, 5)).toBe(4);
    expect(countPedestrians(source, 0, 0, 1)).toBe(1);
    expect(countPedestrians(source, 100, 100, 3)).toBe(0);
  });

  it("includes walkers exactly on the radius", () => {
    expect(countPedestrians(sourceOf([walker(3, 4)]), 0, 0, 5)).toBe(1);
    expect(countPedestrians(sourceOf([walker(3, 4)]), 0, 0, 4.99)).toBe(0);
  });
});

describe("yield factors", () => {
  it("runs free with nobody in front", () => {
    expect(vehicleYieldFactor(0)).toBe(1);
    expect(vehicleYieldFactor(-2)).toBe(1);
  });

  it("slows progressively for a crowd", () => {
    expect(vehicleYieldFactor(1)).toBe(0.45);
    expect(vehicleYieldFactor(2)).toBe(0.25);
    expect(vehicleYieldFactor(3)).toBe(0.12);
    expect(vehicleYieldFactor(20)).toBe(0.12);
  });

  it("is monotonic", () => {
    const factors = [0, 1, 2, 3, 4].map((count) => vehicleYieldFactor(count));
    for (let i = 1; i < factors.length; i += 1) {
      expect(factors[i], "step " + i).toBeLessThanOrEqual(factors[i - 1]!);
    }
  });
});
