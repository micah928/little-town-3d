import { describe, expect, it } from "vitest";
import { DEFAULT_TOWN_CONFIG } from "../../src/world/config";
import { generateTown } from "../../src/world/generation";
import {
  PAGODA_CONFIG,
  buildCompoundMassing,
  pagodaHeight,
} from "../../src/world/historical-buildings/compound-massing-generator";
import type { CompoundMassing, CompoundPart, CompoundPartRole } from "../../src/world/types/compound-massing";

const SIZE = { width: 28, depth: 13 };

const CIVIC = ["yamen", "school", "temple"] as const;

function massing(archetype: (typeof CIVIC)[number], width = SIZE.width, depth = SIZE.depth): CompoundMassing {
  const result = buildCompoundMassing({ archetype, width, depth, floors: 1 });
  if (!result) throw new Error(archetype + " has no compound massing");
  return result;
}

function roles(compound: CompoundMassing): CompoundPartRole[] {
  return compound.parts.map((part) => part.role);
}

function overlaps(a: CompoundPart, b: CompoundPart): boolean {
  return Math.abs(a.x - b.x) < (a.width + b.width) / 2 - 1e-6 && Math.abs(a.z - b.z) < (a.depth + b.depth) / 2 - 1e-6;
}

describe("civic compounds", () => {
  it("gives the yamen a threshold, an office, a waiting room and two courtyards", () => {
    const yamen = massing("yamen");
    expect(roles(yamen)).toEqual(
      expect.arrayContaining(["gate", "yimen", "main-hall", "office", "waiting-hall"])
    );
    const kinds = yamen.courtyards.map((yard) => yard.role);
    expect(kinds).toContain("front");
    expect(kinds).toContain("middle");
    // The task book asks for an interface the occupation layer can staff.
    expect(yamen.spaces.some((space) => space.partRole === "office" && space.kind === "work")).toBe(true);
    expect(yamen.spaces.some((space) => space.partRole === "waiting-hall" && space.kind === "visitor")).toBe(true);
    expect(yamen.blockedRoles).toEqual([]);
    expect(yamen.entrances.length).toBeGreaterThanOrEqual(4);
    for (const entrance of yamen.entrances) {
      expect(entrance.width).toBeGreaterThan(0);
      expect(["north", "south", "east", "west"]).toContain(entrance.facing);
    }
  });

  it("closes the school axis with a lecture hall and keeps teaching rooms on the cross court", () => {
    const school = massing("school");
    const hall = school.parts.find((part) => part.role === "lecture-hall")!;
    expect(hall).toBeDefined();
    expect(hall.x).toBe(0);
    const classroom = school.parts.find((part) => part.role === "classroom")!;
    const study = school.parts.find((part) => part.role === "study")!;
    const library = school.parts.find((part) => part.role === "library")!;
    for (const room of [classroom, study, library]) {
      expect(room, "teaching rooms exist").toBeDefined();
      expect(room.x).not.toBe(0);
      expect(room.doorSide).toBe("x");
    }
    expect(library.z).toBeLessThan(hall.z);
    expect(school.blockedRoles).toEqual([]);
    for (const role of ["lecture-hall", "classroom", "study", "library"] as const) {
      expect(school.spaces.some((space) => space.partRole === role && space.kind === "work"), role).toBe(true);
    }
  });

  it("puts the temple pagoda in its own court, clear of every other mass", () => {
    const temple = massing("temple");
    const pagoda = temple.pagoda!;
    expect(pagoda.storeys).toBe(PAGODA_CONFIG.floors);
    expect(pagoda.storeyHeight).toBe(PAGODA_CONFIG.floorHeight);
    const court = temple.courtyards.find((yard) => yard.role === "pagoda")!;
    expect(court).toBeDefined();
    expect(court.width).toBeGreaterThanOrEqual(pagoda.baseWidth);
    expect(court.depth).toBeGreaterThanOrEqual(pagoda.baseWidth);
    const base = { x: pagoda.x, z: pagoda.z, width: pagoda.baseWidth, depth: pagoda.baseWidth } as CompoundPart;
    for (const part of temple.parts) {
      if (part.role === "court") continue;
      expect(overlaps(base, part), temple.type + " pagoda clears " + part.role).toBe(false);
    }
    expect(temple.blockedRoles).toEqual([]);
  });

  it("shrinks the temple hall instead of letting the tower stand inside it", () => {
    for (const width of [24, 22, 20, 18]) {
      const temple = massing("temple", width, 13);
      const pagoda = temple.pagoda!;
      const hall = temple.parts.find((part) => part.role === "main-hall")!;
      expect(Math.abs(pagoda.x) - pagoda.baseWidth / 2, width + " m lot").toBeGreaterThanOrEqual(hall.width / 2 - 1e-6);
      expect(hall.width).toBeGreaterThan(3);
      expect(temple.blockedRoles).toEqual([]);
    }
  });

  it("reports a pagoda height that the renderer can reproduce from the same numbers", () => {
    const pagoda = massing("temple").pagoda!;
    const drawn = pagoda.baseHeight + pagoda.storeys * (pagoda.storeyHeight + pagoda.storeyGap) + pagoda.capRise + pagoda.finialHeight;
    expect(drawn).toBeCloseTo(PAGODA_CONFIG.totalHeight, 2);
    expect(PAGODA_CONFIG.totalHeight).toBe(pagodaHeight(PAGODA_CONFIG));
  });

  it("returns byte-identical massing for the same input", () => {
    for (const archetype of CIVIC) {
      expect(massing(archetype), archetype).toEqual(massing(archetype));
    }
  });

  it("carries the civic programme into the real town", () => {
    const town = generateTown({
      config: { ...DEFAULT_TOWN_CONFIG, seed: "little-town-001", stylePreset: "northern-song-bianjing" },
    });
    const byArchetype = new Map<string, CompoundMassing>();
    for (const building of town.buildings) {
      const archetype = building.historical?.archetype;
      const compound = building.historical?.compound;
      if (compound && archetype) byArchetype.set(archetype, compound);
    }
    const yamen = byArchetype.get("yamen")!;
    const school = byArchetype.get("school")!;
    const temple = byArchetype.get("temple")!;
    expect(yamen.blockedRoles).toEqual([]);
    expect(school.blockedRoles).toEqual([]);
    expect(temple.blockedRoles).toEqual([]);
    // A seven-storey tower is the skyline the task book asks for, and it is visible
    // because it stands in its own court rather than behind the hall.
    expect(temple.pagoda!.storeys).toBe(7);
    expect(temple.pagoda!.finialHeight).toBeGreaterThan(2);
    expect(yamen.courtyards.length).toBeGreaterThanOrEqual(2);
    expect(school.courtyards.length).toBeGreaterThanOrEqual(3);
    expect(temple.courtyards.some((yard) => yard.role === "pagoda")).toBe(true);
  });
});
