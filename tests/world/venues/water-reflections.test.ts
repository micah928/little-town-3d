import { describe, expect, it } from "vitest";
import type { RiverSystem } from "../../../src/world/types";
import type { VenueLight } from "../../../src/world/venues/venue-types";
import { planWaterReflections } from "../../../src/world/venues/water-reflections";
import { riverDistance } from "../../../src/world/river/river-geometry";

const river = {
  centerline: [
    { x: -100, z: 0 },
    { x: 0, z: 0 },
    { x: 100, z: 0 },
  ],
  width: 24,
} as unknown as RiverSystem;

const lamp = (x: number, z: number): VenueLight => ({ x, y: 2.6, z, preset: "market-lanterns" });

describe("water reflections", () => {
  it("only lights on the bank throw a strip onto the water", () => {
    const plan = planWaterReflections([lamp(0, 13), lamp(40, 13), lamp(0, 60)], river);
    expect(plan).toHaveLength(2);
    for (const strip of plan) {
      // The strip has to lie on the water surface, not on the bank.
      expect(riverDistance(river, { x: strip.x, z: strip.z })).toBeLessThan(river.width / 2);
      expect(Math.abs(strip.rotation)).toBeCloseTo(Math.PI, 5);
      expect(strip.width).toBeGreaterThan(0.8);
      expect(strip.length).toBeGreaterThan(strip.width);
    }
  });

  it("is deterministic and respects the cap", () => {
    const lights = [lamp(0, 13), lamp(20, -13), lamp(40, 13)];
    expect(planWaterReflections(lights, river)).toEqual(planWaterReflections(lights, river));
    expect(planWaterReflections(lights, river, { maxReflections: 1 })).toHaveLength(1);
    expect(planWaterReflections(lights, undefined)).toEqual([]);
  });
});
