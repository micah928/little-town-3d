import { describe, expect, it } from "vitest";
import { DEFAULT_TOWN_CONFIG } from "../../src/world/config";
import { generateTown } from "../../src/world/generation";
import { COMPOUND_ARCHETYPES, buildCompoundMassing } from "../../src/world/historical-buildings/compound-massing-generator";
import type { CompoundCourtyard, CompoundMassing, CompoundPart } from "../../src/world/types/compound-massing";
import type { HistoricalArchetype } from "../../src/data/styles/northern-song/architecture-config";

const SIZE = { width: 23, depth: 15 };
const PAVING: ReadonlySet<CompoundPart["role"]> = new Set(["court", "garden-plot", "stable-yard"]);
/** Ground a route may cross: paved courts and the open gateways the spine runs through. */
const OPEN: ReadonlySet<CompoundPart["role"]> = new Set(["court", "gate", "yimen", "stable-yard"]);

function massing(archetype: HistoricalArchetype, lotArea?: number): CompoundMassing {
  const result = buildCompoundMassing({ archetype, ...SIZE, floors: 2, lotArea });
  if (!result) throw new Error(archetype + " has no compound massing");
  return result;
}

function overlaps(a: CompoundCourtyard, b: CompoundPart): boolean {
  return (
    Math.abs(a.x - b.x) < (a.width + b.width) / 2 - 1e-6 &&
    Math.abs(a.z - b.z) < (a.depth + b.depth) / 2 - 1e-6
  );
}

describe("compound metadata", () => {
  it("measures a yard, entrances, paths and spaces for every compound", () => {
    for (const archetype of COMPOUND_ARCHETYPES) {
      const compound = massing(archetype);
      expect(compound.courtyards.length, archetype + " courtyards").toBeGreaterThan(0);
      expect(compound.entrances.some((entrance) => entrance.role === "gate"), archetype + " gate entrance").toBe(true);
      expect(compound.paths.some((path) => path.kind === "spine"), archetype + " spine").toBe(true);
      expect(compound.spaces.some((space) => space.kind === "entry"), archetype + " entry space").toBe(true);
      expect(compound.spaces.some((space) => space.kind === "assembly"), archetype + " assembly space").toBe(true);
      expect(compound.metadata.courtyardArea, archetype + " courtyard area").toBeGreaterThan(0);
    }
  });

  it("keeps every courtyard inside the walls and clear of every mass", () => {
    for (const archetype of COMPOUND_ARCHETYPES) {
      const compound = massing(archetype);
      for (const yard of compound.courtyards) {
        expect(yard.width, archetype + " courtyard width").toBeGreaterThanOrEqual(2);
        expect(yard.depth, archetype + " courtyard depth").toBeGreaterThanOrEqual(1);
        expect(Math.abs(yard.x) + yard.width / 2, archetype + " courtyard inside x").toBeLessThanOrEqual(compound.yard.width / 2);
        expect(Math.abs(yard.z) + yard.depth / 2, archetype + " courtyard inside z").toBeLessThanOrEqual(compound.yard.depth / 2);
        for (const part of compound.parts) {
          if (PAVING.has(part.role)) continue;
          expect(overlaps(yard, part), archetype + " courtyard over " + part.role).toBe(false);
        }
        if (compound.pagoda && yard.role !== "pagoda") {
          const half = Math.max(compound.pagoda.baseWidth, compound.pagoda.bodyWidth) / 2;
          const clearX = Math.abs(yard.x - compound.pagoda.x) >= yard.width / 2 + half - 1e-6;
          const clearZ = Math.abs(yard.z - compound.pagoda.z) >= yard.depth / 2 + half - 1e-6;
          expect(clearX || clearZ, archetype + " courtyard clears the pagoda").toBe(true);
        }
      }
    }
  });

  it("derives coverage and open space from the parts it actually has", () => {
    const lotArea = SIZE.width * SIZE.depth;
    const compound = massing("courtyard-mansion", lotArea);
    const built = compound.parts.filter((part) => !PAVING.has(part.role)).reduce((total, part) => total + part.width * part.depth, 0);
    expect(compound.metadata.lotArea).toBe(lotArea);
    expect(compound.metadata.footprintArea).toBeCloseTo(built, 1);
    expect(compound.metadata.coverageRatio).toBeCloseTo(built / lotArea, 3);
    expect(compound.metadata.openSpaceRatio).toBeCloseTo(compound.metadata.courtyardArea / lotArea, 3);
    expect(compound.metadata.coverageRatio).toBeGreaterThan(0);
    expect(compound.metadata.coverageRatio).toBeLessThan(1);
    expect(compound.metadata.openSpaceRatio).toBeLessThan(1);
  });

  it("falls back to the walled yard when no lot area is known", () => {
    const compound = massing("temple");
    expect(compound.metadata.lotArea).toBe(SIZE.width * SIZE.depth);
  });

  it("puts one door entrance at the end of every spur", () => {
    const compound = massing("courtyard-mansion");
    const spurs = compound.paths.filter((path) => path.kind === "spur");
    const doors = compound.entrances.filter((entrance) => entrance.role === "hall-door");
    expect(doors.length).toBe(spurs.length);
    for (const spur of spurs) {
      const end = spur.points[spur.points.length - 1];
      const door = doors.find((entry) => entry.partIndex === spur.toPartIndex);
      expect(door, "door for part " + spur.toPartIndex).toBeDefined();
      expect(door?.x).toBeCloseTo(end.x, 3);
      expect(door?.z).toBeCloseTo(end.z, 3);
      expect(door?.partRole).toBe(spur.toRole);
    }
  });

  it("spends every walkable room a place, and never blocks one it wired", () => {
    for (const archetype of COMPOUND_ARCHETYPES) {
      const compound = massing(archetype);
      const served = new Set(compound.paths.filter((path) => path.kind === "spur").map((path) => path.toPartIndex));
      for (const [index, part] of compound.parts.entries()) {
        if (!part.walkable || OPEN.has(part.role) || PAVING.has(part.role)) continue;
        const blocked = compound.blockedRoles.includes(part.role);
        if (!blocked) expect(served.has(index), archetype + " wired part " + part.role + " #" + index).toBe(true);
      }
    }
  });

  it("is deterministic for the same input", () => {
    for (const archetype of COMPOUND_ARCHETYPES) {
      expect(massing(archetype)).toEqual(massing(archetype));
    }
  });

  it("survives the real town: every landmark compound is measurable", () => {
    const town = generateTown({
      config: { ...DEFAULT_TOWN_CONFIG, seed: "little-town-001", stylePreset: "northern-song-bianjing" },
    });
    const compounds = town.buildings.filter((building) => building.historical?.compound);
    expect(compounds.length).toBe(6);
    for (const building of compounds) {
      const compound = building.historical?.compound;
      if (!compound) continue;
      const parcel = town.parcels.find((candidate) => candidate.id === building.parcelId);
      expect(compound.metadata.lotArea, building.id + " lot area").toBeCloseTo(parcel?.area ?? 0, 1);
      expect(compound.metadata.coverageRatio, building.id + " coverage").toBeGreaterThan(0.12);
      expect(compound.metadata.openSpaceRatio, building.id + " open space").toBeGreaterThan(0.05);
      expect(compound.courtyards.length, building.id + " courtyards").toBeGreaterThan(0);
      expect(compound.paths.length, building.id + " paths").toBeGreaterThan(1);
    }
  });
});
