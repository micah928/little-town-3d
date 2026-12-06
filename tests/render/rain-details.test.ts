import { describe, expect, it } from "vitest";
import { cityConfig } from "../../src/world/city-scale";
import { generateTown } from "../../src/world/generation";
import { planRainDetails } from "../../src/render/environment/rain-details";

const world = generateTown({ config: cityConfig("stage6") });

describe("rain details", () => {
  it("plans the same puddles and drips twice for the same world", () => {
    expect(planRainDetails(world)).toEqual(planRainDetails(world));
  });

  it("keeps puddles on the streets and inside the town bounds", () => {
    const { puddles } = planRainDetails(world);
    const { minX, maxX, minZ, maxZ } = world.bounds;
    expect(puddles.length).toBeGreaterThan(8);
    expect(puddles.length).toBeLessThanOrEqual(64);
    for (const puddle of puddles) {
      expect(Number.isFinite(puddle.x)).toBe(true);
      expect(Number.isFinite(puddle.z)).toBe(true);
      expect(puddle.x).toBeGreaterThanOrEqual(minX);
      expect(puddle.x).toBeLessThanOrEqual(maxX);
      expect(puddle.z).toBeGreaterThanOrEqual(minZ);
      expect(puddle.z).toBeLessThanOrEqual(maxZ);
      expect(puddle.radius).toBeGreaterThanOrEqual(0.9);
      expect(puddle.radius).toBeLessThanOrEqual(2.5);
    }
  });

  it("hangs drips off real eaves, above head height and below the ridge", () => {
    const { drips } = planRainDetails(world);
    expect(drips.length).toBeGreaterThan(20);
    expect(drips.length).toBeLessThanOrEqual(120);
    const buildings = new Map(world.buildings.map((building) => [building.id, building]));
    let matched = 0;
    for (const drip of drips) {
      expect(drip.y).toBeGreaterThan(2);
      expect(drip.speed).toBeGreaterThanOrEqual(1.6);
      expect(drip.speed).toBeLessThanOrEqual(2.7);
      for (const building of buildings.values()) {
        if (Math.abs(building.height * 0.94 - drip.y) > 0.01) continue;
        const dx = drip.x - building.position.x;
        const dz = drip.z - building.position.z;
        if (Math.hypot(dx, dz) <= Math.hypot(building.width, building.depth) * 0.6) {
          matched += 1;
          break;
        }
      }
    }
    expect(matched).toBe(drips.length);
  });

  it("honours the caps, so a big city cannot flood the frame", () => {
    const plan = planRainDetails(world, { maxPuddles: 5, maxDrips: 7, maxBuildings: 3 });
    expect(plan.puddles).toHaveLength(5);
    expect(plan.drips).toHaveLength(7);
  });
});
