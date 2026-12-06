import { describe, expect, it } from "vitest";
import { DEFAULT_TOWN_CONFIG } from "../../src/world/config";
import { generateTown } from "../../src/world/generation";
import type { TownWorld } from "../../src/world/types";
import { computeCompoundStats } from "../../src/ui/compound/compound-stats";

const config = { ...DEFAULT_TOWN_CONFIG, seed: "little-town-001", stylePreset: "northern-song-bianjing" } as const;
const town: TownWorld = generateTown({ config });
const stats = computeCompoundStats(town);
const compounds = town.buildings.filter((building) => building.historical?.compound);

describe("compound statistics", () => {
  it("adds up the lot, the footprint and the courtyards it reports", () => {
    expect(stats.compounds).toBe(compounds.length);
    const lot = compounds.reduce((sum, building) => sum + building.historical!.compound!.metadata.lotArea, 0);
    const footprint = compounds.reduce(
      (sum, building) => sum + building.historical!.compound!.metadata.footprintArea,
      0
    );
    const courtyard = compounds.reduce(
      (sum, building) => sum + building.historical!.compound!.metadata.courtyardArea,
      0
    );
    expect(stats.lotArea).toBeCloseTo(lot, 2);
    expect(stats.footprintArea).toBeCloseTo(footprint, 2);
    expect(stats.courtyardArea).toBeCloseTo(courtyard, 2);
    // Area-weighted, so the ratios follow from the totals rather than from an average of ratios.
    expect(stats.coverageRatio).toBeCloseTo(Math.round((footprint / lot) * 1000) / 1000, 3);
    expect(stats.openSpaceRatio).toBeCloseTo(Math.round((courtyard / lot) * 1000) / 1000, 3);
    expect(stats.coverageRatio).toBeGreaterThan(0);
    expect(stats.coverageRatio + stats.openSpaceRatio).toBeLessThanOrEqual(1.001);
  });

  it("tallies every landmark type once", () => {
    expect(stats.types.reduce((sum, row) => sum + row.count, 0)).toBe(stats.compounds);
    const mansion = stats.types.find((row) => row.type === "mansion");
    const yamen = stats.types.find((row) => row.type === "yamen");
    const school = stats.types.find((row) => row.type === "school");
    const temple = stats.types.find((row) => row.type === "temple");
    expect(mansion?.count).toBe(3);
    expect(yamen?.count).toBe(1);
    expect(school?.count).toBe(1);
    expect(temple?.count).toBe(1);
    for (const row of stats.types) {
      expect(row.footprintArea).toBeGreaterThan(0);
      expect(row.lotArea).toBeGreaterThanOrEqual(row.footprintArea);
    }
  });

  it("counts the rooms and the paths that connect them", () => {
    const parts = compounds.reduce((sum, building) => sum + building.historical!.compound!.parts.length, 0);
    expect(stats.rooms.reduce((sum, row) => sum + row.count, 0)).toBe(parts);
    // Sorted heaviest first so the panel leads with the halls, not the walls.
    for (let index = 1; index < stats.rooms.length; index += 1) {
      expect(stats.rooms[index - 1].count).toBeGreaterThanOrEqual(stats.rooms[index].count);
    }
    expect(stats.entrances).toBe(
      compounds.reduce((sum, building) => sum + building.historical!.compound!.entrances.length, 0)
    );
    expect(stats.pathLength).toBeGreaterThan(0);
  });

  it("reports the same frontage the plan measured", () => {
    const plan = town.frontage!;
    expect(stats.frontage).not.toBeNull();
    expect(stats.frontage!.availableLength).toBe(plan.availableLength);
    expect(stats.frontage!.occupiedLength).toBe(plan.occupiedLength);
    expect(stats.frontage!.gapCount).toBe(plan.gapCount);
    expect(stats.frontage!.continuityRatio).toBe(plan.continuityRatio);
    expect(stats.frontage!.activeCommercialRatio).toBeLessThanOrEqual(stats.frontage!.continuityRatio);
  });

  it("is deterministic for the same world", () => {
    expect(computeCompoundStats(town)).toEqual(stats);
  });
});
