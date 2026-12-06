import type { Building } from "../../world/types";
import type { HistoricalArchetype } from "../../data/styles/northern-song/architecture-config";

/**
 * How much of a building is dwelling space. A Song shop house is 前店后宅 or
 * 下店上宅: the ground floor trades, the family lives behind and above it, so
 * only a share of its floor area houses people. Warehouses are watchmen's
 * quarters and civic halls are not homes at all.
 */
const DWELLING_SHARE: Partial<Record<HistoricalArchetype, number>> = {
  house: 1,
  "courtyard-mansion": 1,
  storefront: 0.6,
  pharmacy: 0.6,
  workshop: 0.7,
  inn: 0.8,
  teahouse: 0.5,
  restaurant: 0.5,
};

/** Fewest people a dwelling holds even when it is cramped. */
const MIN_RESIDENTS = 4;
/**
 * Rooms are counted against the average family, not the largest one. With the
 * largest (six) a ward house ends up with too few rooms and the last room can
 * only take what it rolled, so a district of houses never reaches its own
 * capacity: at six the twelve-hundred town stopped at 1,475 of 1,704 beds.
 */
const AVERAGE_HOUSEHOLD = 5;

/**
 * Stage 7 housing policy. Absent, the Stage 6 rules apply unchanged: one
 * household per dwelling, four to seven people in a house, ten in a mansion.
 */
export interface HousingPlan {
  /** Dwelling floor area one resident is allotted, in m². */
  areaPerResident: number;
  /** Most households a single building may hold. */
  maxHouseholdsPerBuilding: number;
}

export interface HousingCapacity {
  buildingId: string;
  residentialEnabled: boolean;
  maxResidents: number;
  householdCapacity: number;
  /** Why the building can (or cannot) hold a household. */
  source: "house" | "mansion" | "none";
}

/**
 * Stage 2.5 only models dwellings as `house` archetypes with a courtyard.
 * Shops, teahouses and warehouses are workplaces, never permanent homes, so
 * they are excluded here instead of being retro-fitted with residents.
 *
 * With a Stage 7 `plan`, the same building stock is read the way a dense Song
 * capital actually worked: every shop house holds families behind and above the
 * counter, and the capacity comes from floor area rather than from one fixed
 * household per roof.
 */
export function deriveHousingCapacity(building: Building, plan?: HousingPlan): HousingCapacity {
  const archetype = building.historical?.archetype;
  const isMansion = archetype === "courtyard-mansion";
  const share = archetype ? DWELLING_SHARE[archetype] : undefined;
  const isDwelling = share !== undefined
    ? share > 0
    : building.type === "house" || building.type === "townhouse" || building.type === "apartment";
  if (!isDwelling) {
    return { buildingId: building.id, residentialEnabled: false, maxResidents: 0, householdCapacity: 0, source: "none" };
  }

  if (plan) {
    const dwellingArea = building.footprintArea * building.floors * (share ?? 1);
    const rooms = Math.max(1, Math.min(plan.maxHouseholdsPerBuilding, Math.ceil(dwellingArea / plan.areaPerResident / AVERAGE_HOUSEHOLD)));
    const maxResidents = Math.max(MIN_RESIDENTS, Math.floor(dwellingArea / plan.areaPerResident));
    return {
      buildingId: building.id,
      residentialEnabled: true,
      maxResidents,
      householdCapacity: rooms,
      source: isMansion ? "mansion" : "house",
    };
  }

  // A courtyard mansion is a dwelling too, but it shelters an extended
  // household rather than one nuclear family.
  if (isMansion) {
    return {
      buildingId: building.id,
      residentialEnabled: true,
      maxResidents: 10,
      householdCapacity: 1,
      source: "mansion",
    };
  }
  const roomy = Math.round(building.footprintArea / 45);
  const maxResidents = Math.max(4, Math.min(7, 4 + (building.floors - 1) + (roomy > 1 ? 1 : 0)));
  return {
    buildingId: building.id,
    residentialEnabled: true,
    maxResidents,
    householdCapacity: 1,
    source: "house",
  };
}

export interface PopulationCapacityReport {
  residentialBuildings: number;
  totalCapacity: number;
  targetResidents: number;
  generatedResidents: number;
  householdCount: number;
  /** What stopped the population from growing further, if anything. */
  limitedBy: "housing" | "target" | null;
  note: string;
}
