import { describe, expect, it } from "vitest";
import { DEFAULT_TOWN_CONFIG } from "../../src/world/config";
import { generateTown } from "../../src/world/generation";
import { buildCompoundMassing } from "../../src/world/historical-buildings/compound-massing-generator";
import type {
  CompoundCourtyardRole,
  CompoundMassing,
  CompoundPartRole,
  CompoundTier,
} from "../../src/world/types/compound-massing";

const SIZE = { width: 23, depth: 15 };
const WALL = 0.32;

function mansion(tier: CompoundTier): CompoundMassing {
  const result = buildCompoundMassing({ archetype: "courtyard-mansion", ...SIZE, floors: 2, tier });
  if (!result) throw new Error("no massing for " + tier);
  return result;
}

const roles = (compound: CompoundMassing): CompoundPartRole[] => compound.parts.map((part) => part.role);
const yards = (compound: CompoundMassing): CompoundCourtyardRole[] => compound.courtyards.map((yard) => yard.role);

describe("mansion tiers", () => {
  it("keeps three distinct programmes, not one layout at three sizes", () => {
    const small = mansion("small");
    const medium = mansion("medium");
    const large = mansion("large");
    expect(small.tier).toBe("small");
    expect(medium.tier).toBe("medium");
    expect(large.tier).toBe("large");
    expect(new Set([small.parts.length, medium.parts.length, large.parts.length]).size).toBe(3);
    // Only the two larger programmes add the ceremonial gate behind the forecourt.
    expect(roles(small)).not.toContain("yimen");
    expect(roles(medium)).toContain("yimen");
    expect(roles(large)).toContain("yimen");
    // The large programme trades the forecourt wings for cross courts and a garden.
    expect(roles(large)).not.toContain("wing");
    expect(roles(large)).toContain("garden-plot");
  });

  it("A: gate, screen wall, wings and rear service rooms", () => {
    const compound = mansion("small");
    expect(yards(compound)).toEqual(["front", "rear"]);
    expect(roles(compound)).toContain("storehouse");
    expect(roles(compound)).toContain("stable");
    const rear = compound.courtyards.find((yard) => yard.role === "rear")!;
    const hall = compound.parts.find((part) => part.role === "main-hall")!;
    expect(rear.z, "the rear yard lies behind the hall").toBeLessThan(hall.z);
    expect(rear.area).toBeGreaterThan(20);
  });

  it("B: two courts behind a second gate, with a study and a storehouse", () => {
    const compound = mansion("medium");
    expect(yards(compound)).toEqual(["front", "middle", "rear"]);
    expect(roles(compound)).toContain("study");
    expect(roles(compound)).toContain("storehouse");
    expect(roles(compound)).not.toContain("kitchen");
    const middle = compound.courtyards.find((yard) => yard.role === "middle")!;
    const yimen = compound.parts.find((part) => part.role === "yimen")!;
    expect(middle.z).toBeLessThan(yimen.z);
    expect(middle.area).toBeGreaterThan(15);
  });

  it("C: cross courts, a garden and a carriage yard down both flanks", () => {
    const compound = mansion("large");
    for (const role of ["servant-room", "kitchen", "storehouse", "study"] as const) {
      expect(roles(compound), role).toContain(role);
    }
    const garden = compound.courtyards.find((yard) => yard.role === "garden")!;
    expect(garden.paved, "a garden is not a paved court").toBe(false);
    expect(garden.area).toBeGreaterThan(8);
    const plot = compound.parts.find((part) => part.role === "garden-plot")!;
    expect(plot.walkable).toBe(false);
    expect(roles(compound)).toContain("stable-yard");
    expect(yards(compound)).toContain("service");
    // The cross rooms open through their side walls, so the ridge turns with them.
    for (const part of compound.parts.filter((item) => item.role === "study" || item.role === "kitchen")) {
      expect(part.doorSide).toBe("x");
    }
    expect(compound.metadata.openSpaceRatio).toBeGreaterThan(0.2);
  });

  it("drops rooms that would not fit instead of stacking them", () => {
    const narrow = buildCompoundMassing({ archetype: "courtyard-mansion", width: 13, depth: 11, floors: 1, tier: "large" });
    expect(narrow).not.toBeNull();
    for (const part of narrow!.parts) {
      expect(part.width).toBeGreaterThan(0);
      expect(part.depth).toBeGreaterThan(0);
    }
    const rooms = narrow!.parts.filter((part) => part.role === "servant-room" || part.role === "kitchen");
    for (const room of rooms) expect(room.depth).toBeGreaterThanOrEqual(1.6);
  });

  it("keeps every yard inside the walls and every door reachable", () => {
    for (const tier of ["small", "medium", "large"] as const) {
      const compound = mansion(tier);
      expect(compound.blockedRoles, tier).toEqual([]);
      for (const yard of compound.courtyards) {
        expect(Math.abs(yard.x) + yard.width / 2, tier + " " + yard.role).toBeLessThanOrEqual(SIZE.width / 2 - WALL + 0.05);
        expect(Math.abs(yard.z) + yard.depth / 2, tier + " " + yard.role).toBeLessThanOrEqual(SIZE.depth / 2 - WALL + 0.05);
        expect(yard.area).toBeGreaterThan(0);
      }
      const covered = compound.courtyards.reduce((total, yard) => total + yard.area, 0);
      expect(compound.metadata.courtyardArea).toBeCloseTo(covered, 1);
    }
  });

  it("builds the same compound twice from the same input", () => {
    for (const tier of ["small", "medium", "large"] as const) {
      expect(mansion(tier)).toEqual(mansion(tier));
    }
  });

  it("gives the largest mansion lot the largest programme", () => {
    const town = generateTown({
      config: { ...DEFAULT_TOWN_CONFIG, seed: "little-town-001", stylePreset: "northern-song-bianjing" },
    });
    const areaOf = (parcelId: string): number => town.parcels.find((parcel) => parcel.id === parcelId)?.area ?? 0;
    const mansions = town.buildings
      .filter((building) => building.historical?.archetype === "courtyard-mansion")
      .sort((a, b) => areaOf(b.parcelId) - areaOf(a.parcelId));
    expect(mansions).toHaveLength(3);
    expect(mansions.map((building) => building.historical!.compound!.tier)).toEqual(["large", "medium", "small"]);
  });
});
