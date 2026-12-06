import { describe, expect, it } from "vitest";
import { dynamicBuildingSpecs } from "../../src/audio/dynamic-building-audio";
import type { TownWorld } from "../../src/world/types";

const building = (id: string, archetype: string, x: number, z: number) => ({
  id,
  position: { x, y: 0, z },
  historical: { archetype },
});

const world = {
  buildings: [
    building("restaurant-a", "restaurant", 1, 1),
    building("restaurant-b", "restaurant", 2, 2),
    building("teahouse-a", "teahouse", 3, 3),
    building("school-a", "school", 4, 4),
    building("courtyard-a", "courtyard-mansion", 5, 5),
    building("temple-a", "temple", 6, 6),
  ],
} as unknown as TownWorld;

describe("dynamic building audio specs", () => {
  it("covers every real building id instead of one archetype representative", () => {
    const specs = dynamicBuildingSpecs(world, new Set());
    expect(specs.map((spec) => spec.buildingId)).toEqual([
      "restaurant-a",
      "restaurant-b",
      "teahouse-a",
      "school-a",
      "courtyard-a",
    ]);
    expect(specs.every((spec) => spec.position[0] > 0)).toBe(true);
  });

  it("keeps the temple out of the continuous interior bed pool", () => {
    const specs = dynamicBuildingSpecs(world, new Set());
    expect(specs.some((spec) => spec.buildingId === "temple-a")).toBe(false);
  });

  it("honours the dedicated base-source exclusion", () => {
    const specs = dynamicBuildingSpecs(world, new Set(["restaurant-a", "school-a"]));
    expect(specs.map((spec) => spec.buildingId)).toEqual(["restaurant-b", "teahouse-a", "courtyard-a"]);
  });
});
