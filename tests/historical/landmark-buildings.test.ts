import { describe, expect, it } from "vitest";
import { DEFAULT_TOWN_CONFIG } from "../../src/world/config";
import { generateTown } from "../../src/world/generation";
import type { TownWorld } from "../../src/world/types";

const town: TownWorld = generateTown({
  config: {
    ...DEFAULT_TOWN_CONFIG,
    seed: "little-town-001",
    stylePreset: "northern-song-bianjing",
  },
});
const LANDMARKS = ["courtyard-mansion", "yamen", "school", "temple"] as const;
const landmarkBuildings = town.buildings.filter((building) =>
  LANDMARKS.includes(building.historical?.archetype as (typeof LANDMARKS)[number])
);

function insideFootprint(x: number, z: number, building: TownWorld["buildings"][number], margin: number): boolean {
  const dx = x - building.position.x;
  const dz = z - building.position.z;
  const cos = Math.cos(-building.rotation);
  const sin = Math.sin(-building.rotation);
  const localX = dx * cos - dz * sin;
  const localZ = dx * sin + dz * cos;
  return Math.abs(localX) <= building.width / 2 + margin && Math.abs(localZ) <= building.depth / 2 + margin;
}

describe("landmark buildings", () => {
  it("places the landmark archetypes, including three courtyard mansions", () => {
    const expected: Record<(typeof LANDMARKS)[number], number> = {
      "courtyard-mansion": 3,
      yamen: 1,
      school: 1,
      temple: 1,
    };
    for (const archetype of LANDMARKS) {
      const matches = town.buildings.filter((building) => building.historical?.archetype === archetype);
      expect(matches, archetype).toHaveLength(expected[archetype]);
      for (const match of matches) {
        expect(match.width, archetype + " width").toBeGreaterThan(15);
        expect(match.depth, archetype + " depth").toBeGreaterThan(11);
      }
    }
  });

  it("fills the reserved mansion lots instead of leaving a lawn", () => {
    const mansions = town.buildings.filter((building) => building.historical?.archetype === "courtyard-mansion");
    for (const mansion of mansions) {
      const parcel = town.parcels.find((candidate) => candidate.id === mansion.parcelId);
      expect(parcel, mansion.id).toBeDefined();
      expect((mansion.width * mansion.depth) / parcel!.area, mansion.id + " lot coverage").toBeGreaterThan(0.55);
    }
  });

  it("keeps every landmark on a finite, non-overlapping footprint", () => {
    for (const building of landmarkBuildings) {
      expect(Number.isFinite(building.position.x)).toBe(true);
      expect(Number.isFinite(building.position.z)).toBe(true);
      expect(building.position.y).toBeGreaterThanOrEqual(0);
      for (const other of landmarkBuildings) {
        if (other.id === building.id) continue;
        const distance = Math.hypot(
          other.position.x - building.position.x,
          other.position.z - building.position.z
        );
        expect(distance, building.id + " vs " + other.id).toBeGreaterThan(8);
      }
    }
  });

  it("clears street props out of the walled compounds", () => {
    for (const prop of town.props) {
      for (const building of landmarkBuildings) {
        expect(
          insideFootprint(prop.position.x, prop.position.z, building, 0.5),
          "prop " + prop.id + " inside " + building.id
        ).toBe(false);
      }
    }
  });
});
