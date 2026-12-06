import { describe, expect, it } from "vitest";
import { DEFAULT_TOWN_CONFIG } from "../../src/world/config";
import { generateTown } from "../../src/world/generation";
import { GeoBatch } from "../../src/render/shared/geo-batch";
import {
  buildCompound,
  isCompoundArchetype,
  type CompoundBatches,
} from "../../src/render/traditional-buildings/compound-layout";
import { PAGODA_CONFIG, pagodaHeight } from "../../src/world/historical-buildings/compound-massing-generator";

const town = generateTown({
  config: {
    ...DEFAULT_TOWN_CONFIG,
    seed: "little-town-001",
    stylePreset: "northern-song-bianjing",
  },
});

function emptyBatches(): CompoundBatches {
  return {
    stone: new GeoBatch(),
    plaster: new GeoBatch(),
    brick: new GeoBatch(),
    timberDark: new GeoBatch(),
    timberWarm: new GeoBatch(),
    roof: new GeoBatch(),
    ridge: new GeoBatch(),
    interior: new GeoBatch(),
  };
}

function extentOf(batches: CompoundBatches): { maxY: number; minX: number; maxX: number; minZ: number; maxZ: number } {
  let maxY = Number.NEGATIVE_INFINITY;
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (const batch of Object.values(batches)) {
    const geometry = batch.build();
    if (!geometry) continue;
    const position = geometry.getAttribute("position");
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const y = position.getY(i);
      const z = position.getZ(i);
      expect(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)).toBe(true);
      maxY = Math.max(maxY, y);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
    geometry.dispose();
  }
  return { maxY, minX, maxX, minZ, maxZ };
}

function vertexCount(batches: CompoundBatches): number {
  let total = 0;
  for (const batch of Object.values(batches)) {
    const geometry = batch.build();
    if (!geometry) continue;
    total += geometry.getAttribute("position").count;
    geometry.dispose();
  }
  return total;
}

describe("compound layout", () => {
  it("recognises exactly the four landmark archetypes", () => {
    for (const archetype of ["courtyard-mansion", "yamen", "school", "temple"] as const) {
      expect(isCompoundArchetype(archetype), archetype).toBe(true);
    }
    for (const archetype of ["house", "storefront", "restaurant", "warehouse"] as const) {
      expect(isCompoundArchetype(archetype), archetype).toBe(false);
    }
  });

  for (const archetype of ["courtyard-mansion", "yamen", "school"] as const) {
    it("builds a walled compound for " + archetype, () => {
      const building = town.buildings.find((candidate) => candidate.historical?.archetype === archetype)!;
      const batches = emptyBatches();
      buildCompound(building, batches);
      for (const name of ["stone", "roof", "ridge", "interior"] as const) {
        expect(batches[name].empty, archetype + " " + name).toBe(false);
      }
      expect(batches.brick.empty && batches.plaster.empty, archetype + " wall").toBe(false);
      expect(batches.timberDark.empty && batches.timberWarm.empty, archetype + " timber").toBe(false);
      const extent = extentOf(batches);
      expect(extent.maxY).toBeGreaterThan(3.5);
      expect(extent.maxY).toBeLessThan(12);
      const margin = Math.max(building.width, building.depth) / 2 + 3;
      expect(extent.maxX - extent.minX, archetype + " width").toBeLessThan(building.width + margin * 2);
      expect(extent.maxZ - extent.minZ, archetype + " depth").toBeLessThan(building.depth + margin * 2);
    });
  }

  it("draws exactly the massing it is given, not the archetype recipe", () => {
    const building = town.buildings.find((candidate) => candidate.historical?.archetype === "courtyard-mansion")!;
    const full = emptyBatches();
    buildCompound(building, full);

    const reduced = structuredClone(building);
    reduced.historical!.compound!.parts = reduced.historical!.compound!.parts.filter(
      (part) => part.role === "gate"
    );
    const trimmed = emptyBatches();
    buildCompound(reduced, trimmed);

    expect(vertexCount(trimmed)).toBeLessThan(vertexCount(full) / 3);
    expect(trimmed.roof.empty).toBe(false);
    expect(trimmed.stone.empty && trimmed.plaster.empty && trimmed.brick.empty).toBe(false);
  });

  it("draws nothing when the massing layer is missing", () => {
    const building = structuredClone(
      town.buildings.find((candidate) => candidate.historical?.archetype === "temple")!
    );
    delete building.historical!.compound;
    const batches = emptyBatches();
    buildCompound(building, batches);
    for (const name of Object.keys(batches) as (keyof CompoundBatches)[]) {
      expect(batches[name].empty, name).toBe(true);
    }
  });

  it("raises the temple pagoda to the height its config asks for", () => {
    const building = town.buildings.find((candidate) => candidate.historical?.archetype === "temple")!;
    const batches = emptyBatches();
    buildCompound(building, batches);
    const extent = extentOf(batches);
    const expected = pagodaHeight(PAGODA_CONFIG);
    expect(extent.maxY, "finial rises to the configured total").toBeGreaterThan(expected - 2);
    expect(extent.maxY, "and no further").toBeLessThan(expected + 2);
    // The tower, not the hall, owns the skyline: the hall roof stays far below it.
    const hall = building.historical!.compound!.parts.find((part) => part.role === "main-hall")!;
    expect(extent.maxY).toBeGreaterThan(hall.height * 3);
  });
});
