import { describe, expect, it } from "vitest";
import { DEFAULT_TOWN_CONFIG } from "../../src/world/config";
import { generateTown } from "../../src/world/generation";
import {
  COMPOUND_ARCHETYPES,
  PAGODA_CONFIG,
  buildCompoundMassing,
  pagodaHeight,
} from "../../src/world/historical-buildings/compound-massing-generator";
import type { CompoundMassing, CompoundPartRole } from "../../src/world/types/compound-massing";
import type { HistoricalArchetype } from "../../src/data/styles/northern-song/architecture-config";

const SIZE = { width: 23, depth: 15 };

/** Every box on the lot that is not ground or wall, i.e. the things a person walks around. */
const MASS_ROLES: CompoundPartRole[] = [
  "gate",
  "main-hall",
  "yimen",
  "wing",
  "side-hall",
  "servant-room",
  "kitchen",
  "storehouse",
  "stable",
  "study",
  "library",
  "lecture-hall",
  "classroom",
  "office",
  "waiting-hall",
  "sutra-hall",
  "monk-cell",
  "dormitory",
  "screen-wall",
];

function massing(archetype: HistoricalArchetype, floors = 2): CompoundMassing {
  const result = buildCompoundMassing({ archetype, ...SIZE, floors });
  if (!result) throw new Error(`${archetype} has no compound massing`);
  return result;
}

/** One hall closes the axis of every compound; a school closes it with its lecture hall. */
const AXIS_HALLS = new Set<CompoundPartRole>(["main-hall", "lecture-hall"]);

function count(massing: CompoundMassing, role: CompoundPartRole): number {
  return massing.parts.filter((part) => part.role === role).length;
}

describe("compound massing", () => {
  it("only the four landmark archetypes form a walled compound", () => {
    expect([...COMPOUND_ARCHETYPES]).toEqual(["courtyard-mansion", "yamen", "school", "temple"]);
    const street: HistoricalArchetype[] = ["house", "storefront", "restaurant", "teahouse", "inn", "pharmacy", "workshop", "warehouse"];
    for (const archetype of street) {
      expect(buildCompoundMassing({ archetype, ...SIZE, floors: 1 }), archetype).toBeNull();
    }
  });

  it("gives every compound a yard, a paved court, a gate and a perimeter wall split at the gate", () => {
    for (const archetype of COMPOUND_ARCHETYPES) {
      const compound = massing(archetype);
      expect(compound.yard).toEqual({ width: SIZE.width, depth: SIZE.depth, wallHeight: 2.35 });
      expect(count(compound, "perimeter-wall"), archetype).toBe(5);
      expect(count(compound, "court"), archetype).toBe(1);
      expect(count(compound, "gate"), archetype).toBe(1);
      expect(compound.parts.filter((part) => AXIS_HALLS.has(part.role)).length, archetype).toBe(1);
      const gate = compound.parts.find((part) => part.role === "gate");
      expect(gate?.walkable, archetype).toBe(true);
      expect(gate?.z, archetype).toBeCloseTo(SIZE.depth / 2 - 1.1, 3);
      const walls = compound.parts.filter((part) => part.role === "perimeter-wall");
      const frontWall = walls.filter((part) => part.z > 0);
      expect(frontWall, archetype).toHaveLength(2);
      const opening = frontWall[1].x - frontWall[0].x - frontWall[0].width / 2 - frontWall[1].width / 2;
      expect(opening, archetype).toBeCloseTo(4.8, 3);
    }
  });

  it("mansion: screen wall against the gate, wings on the forecourt and a hall on the axis", () => {
    const compound = massing("courtyard-mansion");
    expect(compound.tier).toBe("medium");
    expect(compound.parts).toHaveLength(14);
    expect(count(compound, "screen-wall")).toBe(1);
    expect(count(compound, "wing")).toBe(2);
    expect(count(compound, "yimen")).toBe(1);
    const wings = compound.parts.filter((part) => part.role === "wing");
    expect(wings.map((wing) => wing.x)).toEqual([-(SIZE.width / 2 - 1.7), SIZE.width / 2 - 1.7]);
    expect(wings[0].z).toBeCloseTo(wings[1].z, 3);
    const hall = compound.parts.find((part) => part.role === "main-hall");
    expect(hall?.width).toBe(Math.min(SIZE.width - 5.2, 11));
    expect(hall?.z, "the hall sits against the back wall").toBeLessThan(0);
    expect(hall?.form).toBe("gable");
    const screen = compound.parts.find((part) => part.role === "screen-wall");
    const gate = compound.parts.find((part) => part.role === "gate");
    expect(screen!.z, "the screen wall hugs the gate").toBeLessThan(gate!.z - gate!.depth / 2);
    expect(gate!.z - gate!.depth / 2 - screen!.z, "and leaves the forecourt behind it").toBeLessThan(1.2);
    expect(compound.pagoda).toBeUndefined();
  });

  it("mansion: rooms stand inside the walls and never through each other", () => {
    for (const tier of ["small", "medium", "large"] as const) {
      const compound = buildCompoundMassing({ archetype: "courtyard-mansion", ...SIZE, floors: 2, tier });
      if (!compound) throw new Error("no massing for " + tier);
      const rooms = compound.parts.filter((part) => MASS_ROLES.includes(part.role));
      expect(rooms.length, tier).toBeGreaterThanOrEqual(7);
      // The gate is set into the wall opening, so it is the one mass allowed to touch the line.
      for (const room of rooms.filter((part) => part.role !== "gate")) {
        expect(Math.abs(room.x) + room.width / 2, tier + " " + room.role + " inside the side walls").toBeLessThanOrEqual(
          SIZE.width / 2 - 0.16 + 0.03
        );
        expect(Math.abs(room.z) + room.depth / 2, tier + " " + room.role + " inside the front and back walls").toBeLessThanOrEqual(
          SIZE.depth / 2 - 0.16 + 0.03
        );
      }
      const solids = rooms.filter((part) => part.role !== "perimeter-wall");
      for (let i = 0; i < solids.length; i += 1) {
        for (let j = i + 1; j < solids.length; j += 1) {
          const a = solids[i];
          const b = solids[j];
          // A hair of rounding, not a layout clash: the generator works to 1 mm.
          const overlapX =
            Math.min(a.x + a.width / 2, b.x + b.width / 2) - Math.max(a.x - a.width / 2, b.x - b.width / 2) - 0.02;
          const overlapZ =
            Math.min(a.z + a.depth / 2, b.z + b.depth / 2) - Math.max(a.z - a.depth / 2, b.z - b.depth / 2) - 0.02;
          expect(overlapX > 0 && overlapZ > 0, tier + ": " + a.role + " overlaps " + b.role).toBe(false);
        }
      }
    }
  });

  it("yamen: a hall across the axis, a second threshold and two offices on the cross court", () => {
    const compound = massing("yamen");
    expect(compound.parts).toHaveLength(11);
    expect(count(compound, "wing")).toBe(0);
    expect(count(compound, "side-hall")).toBe(0);
    expect(count(compound, "screen-wall")).toBe(0);
    const threshold = compound.parts.find((part) => part.role === "yimen");
    expect(threshold?.walkable).toBe(true);
    expect(threshold?.x).toBe(0);
    const hall = compound.parts.find((part) => part.role === "main-hall");
    expect(hall?.form).toBe("hip");
    expect(hall?.x).toBe(0);
    expect(hall?.width).toBe(Math.min(SIZE.width - 6.4, 13.4));
    // Bigger than any forecourt the same lot allows: the hall is the mass that closes the axis.
    expect(hall!.depth).toBeGreaterThan(compound.courtyards[0].depth);
    const offices = compound.parts.find((part) => part.role === "office");
    const waiting = compound.parts.find((part) => part.role === "waiting-hall");
    expect(offices?.x).toBeLessThan(0);
    expect(waiting?.x).toBeGreaterThan(0);
    expect(offices?.doorSide).toBe("x");
    expect(offices?.z).toBe(waiting?.z);
  });

  it("school: a lecture hall on the axis with classrooms, a study and a library behind", () => {
    const compound = massing("school");
    expect(compound.parts).toHaveLength(11);
    expect(count(compound, "screen-wall")).toBe(0);
    expect(count(compound, "wing")).toBe(0);
    expect(count(compound, "main-hall")).toBe(0);
    const hall = compound.parts.find((part) => part.role === "lecture-hall");
    expect(hall?.x).toBe(0);
    expect(hall?.width).toBe(Math.min(SIZE.width - 8.6, 10));
    expect(hall!.width).toBeLessThan(SIZE.width - 4.4);
    const classroom = compound.parts.find((part) => part.role === "classroom");
    const study = compound.parts.find((part) => part.role === "study");
    const library = compound.parts.find((part) => part.role === "library");
    expect(classroom?.x).toBeLessThan(0);
    expect(study?.x).toBeGreaterThan(0);
    expect(library?.x).toBeLessThan(0);
    expect(library!.z).toBeLessThan(hall!.z);
  });

  it("temple: a hip hall on the axis, cloisters to the east and a seven-storey pagoda in its own western court", () => {
    const compound = massing("temple");
    expect(compound.parts).toHaveLength(10);
    expect(count(compound, "wing")).toBe(0);
    const hall = compound.parts.find((part) => part.role === "main-hall");
    expect(hall?.x).toBe(0);
    expect(hall?.width).toBeLessThanOrEqual(Math.min(SIZE.width - 8.0, 12));
    const sutra = compound.parts.find((part) => part.role === "sutra-hall");
    const cell = compound.parts.find((part) => part.role === "monk-cell");
    expect(sutra?.x).toBeGreaterThan(0);
    expect(cell?.x).toBeGreaterThan(0);
    expect(cell!.z).toBeLessThan(sutra!.z);
    const pagoda = compound.pagoda!;
    expect(pagoda.storeys).toBe(PAGODA_CONFIG.floors);
    expect(pagoda.storeyHeight).toBe(PAGODA_CONFIG.floorHeight);
    expect(pagoda.baseWidth).toBe(PAGODA_CONFIG.baseWidth);
    expect(pagoda.bodyWidth).toBe(PAGODA_CONFIG.baseWidth - 0.6);
    expect(pagoda.taper).toBeCloseTo(pagoda.bodyWidth * (1 - PAGODA_CONFIG.taperRatio), 6);
    expect(pagoda.eaveOverhang).toBe(PAGODA_CONFIG.roofOverhang);
    // West of the hall in its own court: wide enough for the base, so the tower
    // never rises out of the hall's roof.
    expect(pagoda.x).toBeLessThan(0);
    const tower = compound.courtyards.find((yard) => yard.role === "pagoda")!;
    expect(tower).toBeDefined();
    expect(tower.width).toBeGreaterThanOrEqual(pagoda.baseWidth);
    expect(tower.paved).toBe(true);
    expect(Math.abs(tower.x - pagoda.x)).toBeLessThan(1e-6);
    expect(tower.x + tower.width / 2).toBeLessThanOrEqual(-hall!.width / 2 + 1e-6);
  });

  it("declares the pagoda height it actually draws, storey by storey", () => {
    expect(PAGODA_CONFIG.totalHeight).toBe(pagodaHeight(PAGODA_CONFIG));
    const pagoda = massing("temple").pagoda!;
    const drawn = pagoda.baseHeight + pagoda.storeys * (pagoda.storeyHeight + pagoda.storeyGap) + pagoda.capRise + pagoda.finialHeight;
    expect(drawn).toBeCloseTo(PAGODA_CONFIG.totalHeight, 2);
    // Storeys keep stepping in, so the tower reads as a tower and not a slab.
    expect(pagoda.taper).toBeGreaterThan(0);
    expect(pagoda.bodyWidth - pagoda.storeys * pagoda.taper).toBeGreaterThan(2.0);
  });

  it("scales the main hall with the storey count, capped at 6.6 m", () => {
    const single = massing("courtyard-mansion", 1).parts.find((part) => part.role === "main-hall");
    const triple = massing("courtyard-mansion", 3).parts.find((part) => part.role === "main-hall");
    expect(single?.height).toBe(4.1);
    expect(single?.floors).toBe(1);
    expect(triple?.height).toBe(6.6);
    expect(triple?.floors).toBe(3);
  });

  it("every landmark building in the generated town carries compound massing inside its own footprint", () => {
    const town = generateTown({
      config: { ...DEFAULT_TOWN_CONFIG, seed: "little-town-001", stylePreset: "northern-song-bianjing" },
    });
    const landmarks = town.buildings.filter((building) =>
      COMPOUND_ARCHETYPES.has(building.historical?.archetype as HistoricalArchetype)
    );
    expect(landmarks.length).toBeGreaterThanOrEqual(6);
    for (const building of landmarks) {
      const compound = building.historical?.compound;
      expect(compound, building.id).toBeDefined();
      expect(compound?.parts.length, building.id).toBeGreaterThan(8);
      const axisHalls = compound!.parts.filter((part) => AXIS_HALLS.has(part.role));
      expect(axisHalls.length, building.id + " axis hall").toBe(1);
      expect(axisHalls[0].x, building.id + " axis hall on the axis").toBe(0);
      expect(count(compound as CompoundMassing, "gate"), building.id).toBe(1);
      expect(compound?.yard.width, building.id).toBeCloseTo(building.width, 3);
      expect(compound?.yard.depth, building.id).toBeCloseTo(building.depth, 3);
      expect(building.historical?.archetype === "temple").toBe(Boolean(compound?.pagoda));
    }
    expect(town.buildings.filter((building) => building.historical?.compound === undefined).length).toBeGreaterThan(0);
  });
});
