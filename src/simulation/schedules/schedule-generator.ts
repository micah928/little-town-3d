import { seededInt, seededRandom } from "../../core/random";
import { OCCUPATIONS_BY_ID } from "../occupations/occupation-definitions";
import { nearestLocation, type LocationIndex } from "../locations";
import type { Workplace } from "../occupations/business-types";
import type { Resident } from "../residents/resident-types";
import type { ActivityType } from "./activity-types";
import type { DailySchedule, LocationSlot, ScheduleEntry, ScheduleTemplate } from "./schedule-types";
import { templateFor } from "./schedule-templates";

export interface ScheduleGenerationInput {
  seed: string;
  residents: Resident[];
  locations: LocationIndex;
  /** Posts map to the building, dock or street they occupy. */
  workplaces?: Workplace[];
}

const MIN_BLOCK = 20;

/**
 * Bind a template's abstract slots to real ids. Every fallback chain ends at the
 * resident's own home, so an entry can never point at a missing location.
 */
function resolveSlot(
  slot: LocationSlot,
  resident: Resident,
  locations: LocationIndex,
  workplaceLocation: Map<string, string>
): string {
  const home = resident.homeBuildingId;
  const fallback = (ids: string[]): string | undefined =>
    nearestLocation(locations, ids, locations.byId.get(home)?.position ?? { x: 0, z: 0 });

  switch (slot) {
    case "home":
      return home;
    case "workplace":
      return (resident.workplaceId ? workplaceLocation.get(resident.workplaceId) : undefined) ?? home;
    case "market":
      return fallback(locations.marketRoads) ?? resident.workplaceId ?? home;
    case "teahouse":
      return fallback(locations.teahouses) ?? fallback(locations.marketRoads) ?? home;
    case "restaurant":
      return fallback(locations.restaurants) ?? fallback(locations.marketRoads) ?? home;
    case "riverside":
      return fallback(locations.riversideRoads) ?? fallback(locations.marketRoads) ?? home;
    case "park":
      return fallback(locations.parks) ?? fallback(locations.riversideRoads) ?? home;
    case "school":
      return fallback(locations.schools) ?? fallback(locations.marketRoads) ?? home;
    case "temple":
      return fallback(locations.temples) ?? fallback(locations.parks) ?? home;
    case "neighbor":
      return fallback(locations.houses.filter((id) => id !== home)) ?? home;
  }
}

/**
 * Nudge interior boundaries so two neighbours on the same template are not
 * identical, while keeping the day contiguous and each block usable.
 */
function jitterBoundaries(template: ScheduleTemplate, seed: string): number[] {
  const rng = seededRandom(seed);
  const boundaries = template.blocks.map((b) => b.startMinute);
  boundaries.push(1440);
  for (let i = 1; i < boundaries.length - 1; i++) {
    const shift = Math.round((rng() - 0.5) * 16);
    const previous = boundaries[i - 1];
    const next = boundaries[i + 1];
    boundaries[i] = Math.min(next - MIN_BLOCK, Math.max(previous + MIN_BLOCK, boundaries[i] + shift));
  }
  return boundaries;
}

const ERRAND_MIN_MINUTES = 45;
const ERRAND_MAX_PER_RESIDENT = 2;
const ERRAND_MAX_METRES = 150;
const ERRAND_CHANCE = 0.55;

/** Home leisure that a Song-era townsman would plausibly take outside instead. */
const ERRAND_TARGETS: Partial<Record<ActivityType, LocationSlot[]>> = {
  eating: ["teahouse", "restaurant"],
  family_time: ["teahouse"],
  resting: ["teahouse"],
  socializing: ["teahouse"],
};

/**
 * Turn some home-based leisure blocks into the same block at a teahouse or
 * restaurant, so the street carries a steady trickle of adults instead of one
 * synchronised wave. Times are untouched: only the place changes.
 */
function applyErrands(
  entries: ScheduleEntry[],
  resident: Resident,
  locations: LocationIndex,
  workplaceLocation: Map<string, string>,
  seed: string
): void {
  if (resident.lifeStage === "child") return;
  const home = locations.byId.get(resident.homeBuildingId)?.position ?? { x: 0, z: 0 };
  const rng = seededRandom(`${seed}:errand:${resident.id}`);
  let applied = 0;
  for (let index = 1; index < entries.length - 1 && applied < ERRAND_MAX_PER_RESIDENT; index++) {
    const entry = entries[index];
    const targets = ERRAND_TARGETS[entry.activity];
    if (!targets || entry.locationId !== resident.homeBuildingId) continue;
    if (entry.endMinute - entry.startMinute < ERRAND_MIN_MINUTES) continue;
    if (rng() > ERRAND_CHANCE) continue;
    const slot = targets[Math.floor(rng() * targets.length) % targets.length];
    const candidate = resolveSlot(slot, resident, locations, workplaceLocation);
    const point = locations.byId.get(candidate)?.position;
    if (!candidate || candidate === resident.homeBuildingId || !point) continue;
    if (Math.hypot(point.x - home.x, point.z - home.z) > ERRAND_MAX_METRES) continue;
    entry.locationId = candidate;
    applied += 1;
  }
}

const TEMPLE_VISIT_CHANCE = 0.2;
const TEMPLE_VISIT_MIN_MINUTES = 30;

/**
 * A temple with monks but no congregation is scenery. A share of the adults
 * spends one long home block of the day incensing instead; the block and its
 * time are untouched, only the place and the wording change. Its own seed
 * namespace keeps the teahouse errands above bit-identical.
 */
function applyTempleVisits(entries: ScheduleEntry[], resident: Resident, locations: LocationIndex, seed: string): void {
  if (resident.lifeStage === "child") return;
  if (locations.temples.length === 0) return;
  const rng = seededRandom(`${seed}:temple:${resident.id}`);
  if (rng() > TEMPLE_VISIT_CHANCE) return;
  const temple = resolveSlot("temple", resident, locations, new Map());
  if (!temple || locations.byId.get(temple)?.kind !== "building") return;
  for (const entry of entries) {
    if (entry.activity !== "resting" || entry.locationId !== resident.homeBuildingId) continue;
    if (entry.endMinute - entry.startMinute < TEMPLE_VISIT_MIN_MINUTES) continue;
    entry.activity = "praying";
    entry.locationId = temple;
    entry.description = "入寺进香";
    return;
  }
}

export function generateSchedules(input: ScheduleGenerationInput): DailySchedule[] {
  const workplaceLocation = new Map(
    (input.workplaces ?? []).map((workplace) => [workplace.id, workplace.locationId] as const)
  );
  const schedules: DailySchedule[] = [];
  for (const resident of input.residents) {
    const definition = resident.occupationId ? OCCUPATIONS_BY_ID.get(resident.occupationId) : undefined;
    const template = templateFor(definition?.dailyScheduleTemplateId);
    const boundaries = jitterBoundaries(template, `${input.seed}:schedule:${resident.id}`);
    const entries: ScheduleEntry[] = template.blocks.map((block, index) => ({
      id: `${resident.id}-e${String(index).padStart(2, "0")}`,
      startMinute: boundaries[index],
      endMinute: boundaries[index + 1],
      activity: block.entry.activity,
      locationId: resolveSlot(block.entry.location, resident, input.locations, workplaceLocation),
      description: block.entry.description,
    }));
    applyErrands(entries, resident, input.locations, workplaceLocation, input.seed);
    applyTempleVisits(entries, resident, input.locations, input.seed);
    schedules.push({
      id: `schedule-${resident.id}`,
      residentId: resident.id,
      entries,
    });
  }
  return schedules;
}

/** Deterministic tie-breaker used by tests and the UI legend. */
export function scheduleSignature(schedule: DailySchedule): string {
  return schedule.entries.map((e) => `${e.startMinute}-${e.endMinute}:${e.activity}`).join("|");
}

export function scheduleVariation(seed: string, residentId: string): number {
  return seededInt(`${seed}:variation:${residentId}`, 0, 3);
}
