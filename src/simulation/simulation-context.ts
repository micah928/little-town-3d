import type { TownWorld } from "../world/types";
import type { Household } from "./households/household-types";
import { buildHouseholdRelations, type RelationLink } from "./households/household-relations";
import type { Business, Workplace } from "./occupations/business-types";
import type { Resident } from "./residents/resident-types";
import { buildLocationIndex, type LocationIndex } from "./locations";
import type { DailySchedule } from "./schedules/schedule-types";
import type { TownSimulationWorld } from "./population-world";
import { buildVenueIndex, type VenueCapacity } from "./venues/venue-capacity";

/**
 * Derived lookups around the serializable world. Maps are rebuilt on demand, so
 * the world itself stays JSON-safe and can be stored or compared verbatim.
 */
export interface SimulationContext {
  town: TownWorld;
  world: TownSimulationWorld;
  locations: LocationIndex;
  residentsById: Map<string, Resident>;
  householdsById: Map<string, Household>;
  schedulesByResidentId: Map<string, DailySchedule>;
  workplacesById: Map<string, Workplace>;
  businessesById: Map<string, Business>;
  businessByBuildingId: Map<string, Business>;
  /** Public capacity of every building that has a programme: shops, halls, schools. */
  venues: Map<string, VenueCapacity>;
  relations: Map<string, RelationLink[]>;
}

export function createSimulationContext(town: TownWorld, world: TownSimulationWorld): SimulationContext {
  return {
    town,
    world,
    locations: buildLocationIndex(town),
    residentsById: new Map(world.residents.map((r) => [r.id, r] as const)),
    householdsById: new Map(world.households.map((h) => [h.id, h] as const)),
    schedulesByResidentId: new Map(world.schedules.map((s) => [s.residentId, s] as const)),
    workplacesById: new Map(world.workplaces.map((work) => [work.id, work] as const)),
    businessesById: new Map(world.businesses.map((b) => [b.id, b] as const)),
    businessByBuildingId: new Map(world.businesses.map((b) => [b.buildingId, b] as const)),
    venues: buildVenueIndex(town, world.workplaces),
    relations: buildHouseholdRelations(world.households, world.residents),
  };
}
