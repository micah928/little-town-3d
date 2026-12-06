import { describe, expect, it } from "vitest";
import { DEFAULT_TOWN_CONFIG } from "../../../src/world/config";
import { generateTown } from "../../../src/world/generation";
import { generateBusinesses } from "../../../src/simulation/occupations/occupation-generator";
import { buildVenueIndex, deriveVenueCapacity } from "../../../src/simulation/venues/venue-capacity";

const config = { ...DEFAULT_TOWN_CONFIG, seed: "little-town-001", stylePreset: "northern-song-bianjing" } as const;
const town = generateTown({ config });
const { businesses, workplaces } = generateBusinesses(town);
const venues = buildVenueIndex(town, workplaces);
const buildingById = new Map(town.buildings.map((building) => [building.id, building] as const));

describe("venue capacity", () => {
  it("gives every operating business a place to hold its staff and guests", () => {
    expect(businesses.length).toBeGreaterThan(30);
    for (const business of businesses) {
      const venue = venues.get(business.buildingId);
      expect(venue, business.buildingId).toBeDefined();
      expect(venue!.staff).toBe(business.capacity);
      expect(venue!.guests).toBeGreaterThan(0);
      expect(venue!.floors).toHaveLength(buildingById.get(business.buildingId)!.floors);
      expect(venue!.serviceArea).toBeGreaterThan(0);
      expect(venue!.entranceWidth).toBeGreaterThanOrEqual(1.6);
      expect(venue!.entrancePerMinute).toBeCloseTo(venue!.entranceWidth * 0.6 * 60, 1);
    }
  });

  it("reads the storeys as a programme, not as one tall room", () => {
    const tower = town.buildings.find(
      (building) => building.historical?.archetype === "restaurant" && building.floors >= 4
    );
    expect(tower).toBeDefined();
    const venue = venues.get(tower!.id)!;
    expect(venue.floors[0].use).toBe("shopfront");
    expect(venue.floors[venue.floors.length - 1].use).toBe("lookout");
    expect(new Set(venue.floors.map((floor) => floor.use)).size).toBeGreaterThanOrEqual(3);
    // Seating above the shopfront is what makes the extra storeys earn.
    const upperSeats = venue.floors.slice(1).reduce((sum, floor) => sum + floor.seats, 0);
    expect(upperSeats).toBeGreaterThan(venue.floors[0].seats);
    // Ground floor holds browsers at the counter; the storeys above hold seats.
    expect(venue.floors[0].standing).toBe(6);
    expect(venue.guests).toBe(upperSeats + venue.floors[0].standing);
  });

  it("counts a school, a yamen and a temple as places with a public programme", () => {
    const school = town.buildings.find((building) => building.historical?.archetype === "school")!;
    const yamen = town.buildings.find((building) => building.historical?.archetype === "yamen")!;
    const temple = town.buildings.find((building) => building.historical?.archetype === "temple")!;
    expect(venues.get(school.id)!.floors[0]).toMatchObject({ use: "classroom", seats: 24 });
    expect(venues.get(yamen.id)!.floors[0]).toMatchObject({ use: "hall", seats: 12 });
    expect(venues.get(temple.id)!.floors[0]).toMatchObject({ use: "shrine", seats: 16 });
    // Their door is the compound gate, not a 2.4 m shopfront opening.
    for (const building of [school, yamen, temple]) {
      const gate = building.historical!.compound!.entrances.find((entrance) => entrance.role === "gate")!;
      expect(venues.get(building.id)!.entranceWidth).toBeCloseTo(gate.width, 3);
    }
    expect(venues.get(school.id)!.staff).toBe(2);
    expect(venues.get(yamen.id)!.staff).toBe(3);
  });

  it("leaves plain dwellings out of the venue index", () => {
    const house = town.buildings.find((building) => building.historical?.archetype === "house")!;
    expect(venues.has(house.id)).toBe(false);
    expect(deriveVenueCapacity(house, 0)).toBeNull();
  });
});
