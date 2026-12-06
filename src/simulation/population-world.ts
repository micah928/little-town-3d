import type { TownWorld } from "../world/types";
import { generateHouseholds } from "./households/household-generator";
import type { Household } from "./households/household-types";
import type { PopulationCapacityReport } from "./households/housing-capacity";
import type { Business, Workplace } from "./occupations/business-types";
import { generateBusinesses } from "./occupations/occupation-generator";
import { assignWorkplaces } from "./occupations/workplace-assignment";
import { alignOpeningHours } from "./occupations/opening-hours";
import type { Resident } from "./residents/resident-types";
import { buildLocationIndex } from "./locations";
import { generateSchedules } from "./schedules/schedule-generator";
import { applyFamilyOutings, type FamilyOuting } from "./schedules/family-outings";
import { validateSchedules, type ScheduleIssue } from "./schedules/schedule-validator";
import type { DailySchedule } from "./schedules/schedule-types";
import { resolveActivity } from "./runtime/activity-resolver";
import type { ResidentRuntimeState } from "./runtime/runtime-types";
import { DEFAULT_START_MINUTE_OF_DAY } from "./clock/clock-types";
import type { ClockSettings } from "./almanac/almanac-types";
import type { WeatherType } from "./weather/weather-types";

export interface PopulationConfig {
  /** Upper bound; the real count is capped by housing the town actually has. */
  targetResidents?: number;
  startMinuteOfDay?: number;
  /** Absolute minute since day 1 00:00; opens the clock on a later calendar day. */
  startTotalMinutes?: number;
  /** Debug override: hold one sky for the whole run. */
  forcedWeather?: WeatherType;
  /** Clock mode, time zone and almanac anchor; defaults to historical Bianjing. */
  clockSettings?: ClockSettings;
}

export const DEFAULT_POPULATION_TARGET = 100;

export interface EmploymentReport {
  employed: number;
  unemployedAdults: number;
  homemakers: number;
  unfilledSlots: number;
  slotsTotal: number;
}

/** Everything the simulation owns. Plain data only — no Three.js objects. */
export interface TownSimulationWorld {
  townId: string;
  seed: string;
  households: Household[];
  residents: Resident[];
  businesses: Business[];
  workplaces: Workplace[];
  schedules: DailySchedule[];
  runtimeStates: ResidentRuntimeState[];
  capacityReport: PopulationCapacityReport;
  employment: EmploymentReport;
  scheduleIssues: ScheduleIssue[];
  /** Households that eat out together, for the UI and tests. */
  familyOutings?: FamilyOuting[];
}

/**
 * Build the population in the order the brief requires: homes first (they cap
 * everything), then businesses, then hiring, then schedules.
 */
export function buildPopulationWorld(town: TownWorld, config: PopulationConfig = {}): TownSimulationWorld {
  const seed = `${town.seed}:population`;
  // A Stage 7 town carries its housing policy on the world config, so the city
  // generator and the population agree on how many people the roofs can hold.
  const housing = town.config.population;
  const householdsResult = generateHouseholds({
    seed,
    buildings: town.buildings,
    targetResidents: config.targetResidents ?? housing?.targetPopulation ?? DEFAULT_POPULATION_TARGET,
    plan: housing
      ? { areaPerResident: housing.areaPerResident, maxHouseholdsPerBuilding: housing.maxHouseholdsPerBuilding }
      : undefined,
  });

  const businessResult = generateBusinesses(town);
  const assignment = assignWorkplaces({
    seed,
    residents: householdsResult.residents,
    workplaces: businessResult.workplaces,
    slots: businessResult.slots,
  });

  // Fold the roster back onto the full business records the world exposes.
  const summaryById = new Map(assignment.businesses.map((business) => [business.id, business] as const));
  const businesses = businessResult.businesses.map((business) => ({
    ...business,
    ownerIds: summaryById.get(business.id)?.ownerIds ?? [],
    employeeIds: summaryById.get(business.id)?.employeeIds ?? [],
  }));

  const locations = buildLocationIndex(town);
  const schedules = generateSchedules({
    seed,
    residents: assignment.residents,
    locations,
    workplaces: assignment.workplaces,
  });
  const familyOutings = applyFamilyOutings({
    seed,
    households: householdsResult.households,
    locations,
    schedules,
  });
  alignOpeningHours(businesses, assignment.workplaces, schedules);
  const { issues } = validateSchedules(schedules, locations);

  const startMinute = config.startMinuteOfDay ?? DEFAULT_START_MINUTE_OF_DAY;
  const scheduleByResident = new Map(schedules.map((s) => [s.residentId, s] as const));
  const runtimeStates: ResidentRuntimeState[] = [];
  for (const resident of assignment.residents) {
    const schedule = scheduleByResident.get(resident.id);
    if (!schedule) continue;
    runtimeStates.push(resolveActivity(resident, schedule, startMinute).state);
  }

  return {
    townId: town.id,
    seed,
    households: householdsResult.households,
    residents: assignment.residents,
    businesses,
    workplaces: assignment.workplaces,
    schedules,
    runtimeStates,
    capacityReport: householdsResult.report,
    employment: assignment.employment,
    scheduleIssues: issues,
    familyOutings,
  };
}
