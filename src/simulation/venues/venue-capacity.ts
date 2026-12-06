import type { HistoricalArchetype } from "../../data/styles/northern-song/architecture-config";
import type { Building, TownWorld } from "../../world/types";
import type { FloorUse } from "../../world/riverfront/frontage-types";
import { floorUsesFor } from "../../world/riverfront/floor-uses";
import type { Workplace } from "../occupations/business-types";

/** Ground-floor browsing room at a counter that has no seating. */
const STANDING_ROOM = 6;
/** Pedestrian flow through a door: persons per metre of clear width per second. */
const FLOW_PER_METRE_SECOND = 0.6;
/** Riverfront shopfronts are drawn with a 2.4 m door; row shops narrow with width. */
const NOMINAL_DOOR = 2.4;

const VENUE_ARCHETYPES = new Set<HistoricalArchetype>([
  "restaurant",
  "teahouse",
  "storefront",
  "pharmacy",
  "inn",
  "workshop",
  "warehouse",
  "yamen",
  "school",
  "temple",
]);

/** One storey as a place people can occupy. */
export interface VenueFloor {
  level: number;
  use: FloorUse["use"];
  seats: number;
  standing: number;
  guests: number;
}

/**
 * What a building can hold once its storeys are read as a programme instead of
 * a height. Staff comes from the workplace posts, guests from seats and standing
 * room, and the door width caps how fast either can walk in.
 */
export interface VenueCapacity {
  buildingId: string;
  archetype: HistoricalArchetype;
  staff: number;
  guests: number;
  /** Floor area of the ground storey in square metres. */
  serviceArea: number;
  entranceWidth: number;
  entrancePerMinute: number;
  floors: VenueFloor[];
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** A building with no public programme has no venue capacity. */
export function deriveVenueCapacity(building: Building, staff: number): VenueCapacity | null {
  const archetype = building.historical?.archetype;
  if (!archetype || !VENUE_ARCHETYPES.has(archetype)) return null;
  const uses = building.historical?.floorUses ?? floorUsesFor(archetype, building.floors);
  const floors: VenueFloor[] = uses.map((use) => {
    const standing = use.level === 1 && use.seats === 0 ? STANDING_ROOM : 0;
    return { level: use.level, use: use.use, seats: use.seats, standing, guests: use.seats + standing };
  });
  if (floors.length === 0) return null;
  const guests = floors.reduce((sum, floor) => sum + floor.guests, 0);
  const gate = building.historical?.compound?.entrances.find((entrance) => entrance.role === "gate");
  const entranceWidth = round(gate?.width ?? Math.min(NOMINAL_DOOR, building.width * 0.34), 3);
  return {
    buildingId: building.id,
    archetype,
    staff,
    guests,
    serviceArea: round(building.width * building.depth, 2),
    entranceWidth,
    entrancePerMinute: round(entranceWidth * FLOW_PER_METRE_SECOND * 60, 1),
    floors,
  };
}

/**
 * Capacity per building, staffed by the posts that actually exist there. Civic
 * buildings are included: a school holds pupils, not customers.
 */
export function buildVenueIndex(town: TownWorld, workplaces: readonly Workplace[]): Map<string, VenueCapacity> {
  const staffByBuilding = new Map<string, number>();
  for (const workplace of workplaces) {
    if (!workplace.buildingId) continue;
    staffByBuilding.set(workplace.buildingId, (staffByBuilding.get(workplace.buildingId) ?? 0) + workplace.capacity);
  }
  const venues = new Map<string, VenueCapacity>();
  for (const building of town.buildings) {
    const venue = deriveVenueCapacity(building, staffByBuilding.get(building.id) ?? 0);
    if (venue) venues.set(building.id, venue);
  }
  return venues;
}
