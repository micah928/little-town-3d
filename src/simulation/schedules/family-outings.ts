import { seededInt, seededRandom } from "../../core/random";
import { nearestLocation, type LocationIndex } from "../locations";
import type { Household } from "../households/household-types";
import type { DailySchedule, ScheduleEntry } from "./schedule-types";

export interface FamilyOuting {
  householdId: string;
  homeBuildingId: string;
  /** Restaurant or teahouse the whole household sits down in. */
  venue: "restaurant" | "teahouse";
  locationId: string;
  startMinute: number;
  endMinute: number;
  /** Members whose schedule was actually moved; at least two. */
  memberIds: string[];
}

export interface FamilyOutingInput {
  seed: string;
  households: readonly Household[];
  locations: LocationIndex;
  schedules: readonly DailySchedule[];
  /** Share of households that eat out together; one in three by default. */
  chance?: number;
}

export const FAMILY_OUTING_CHANCE = 0.32;
const WINDOW_START_MIN = 11 * 60 + 30;
const WINDOW_START_MAX = 12 * 60 + 30;
const WINDOW_LENGTH = 90;
const LEISURE_ACTIVITIES = new Set(["eating", "family_time", "resting"]);

/**
 * A household that eats out together is the cheapest honest form of "共同外出":
 * no new trip type, no second schedule, just the same midday meal at one real
 * restaurant instead of at home. Only home-based leisure moves — a shift or a
 * school lesson is never rewritten, and every member keeps their own start time.
 *
 * Its seed namespace (`:outing:`) keeps the errand and temple decisions of
 * `generateSchedules` bit-identical.
 */
export function applyFamilyOutings(input: FamilyOutingInput): FamilyOuting[] {
  const chance = input.chance ?? FAMILY_OUTING_CHANCE;
  const schedules = new Map(input.schedules.map((schedule) => [schedule.residentId, schedule] as const));

  const outings: FamilyOuting[] = [];
  for (const household of [...input.households].sort((a, b) => a.id.localeCompare(b.id))) {
    const roll = seededRandom(`${input.seed}:outing:${household.id}`)();
    if (roll > chance) continue;
    const home = input.locations.byId.get(household.homeBuildingId)?.position ?? { x: 0, z: 0 };
    const venue: FamilyOuting["venue"] = seededRandom(`${input.seed}:outing-kind:${household.id}`)() < 0.6
      ? "restaurant"
      : "teahouse";
    const candidates = venue === "restaurant" ? input.locations.restaurants : input.locations.teahouses;
    const locationId = nearestLocation(input.locations, [...candidates], home);
    if (!locationId || locationId === household.homeBuildingId) continue;
    const startMinute = seededInt(
      `${input.seed}:outing-start:${household.id}`,
      WINDOW_START_MIN,
      WINDOW_START_MAX,
    );
    const endMinute = startMinute + WINDOW_LENGTH;

    // A member only joins if the *whole* window is home leisure for them: half a
    // meal at the restaurant and half an errand elsewhere is not a family outing.
    const eligible: { residentId: string; entries: ScheduleEntry[] }[] = [];
    for (const member of [...household.members].sort((a, b) => a.residentId.localeCompare(b.residentId))) {
      const schedule = schedules.get(member.residentId);
      if (!schedule) continue;
      const entries = schedule.entries.filter((entry) => entry.startMinute < endMinute && entry.endMinute > startMinute);
      if (entries.length === 0) continue;
      const staysHome = entries.every(
        (entry) => entry.locationId === household.homeBuildingId && LEISURE_ACTIVITIES.has(entry.activity),
      );
      if (!staysHome) continue;
      eligible.push({ residentId: member.residentId, entries });
    }
    if (eligible.length < 2) continue;

    const activity = venue === "restaurant" ? "eating" : "socializing";
    const description = venue === "restaurant" ? "阖家赴宴" : "阖家饮茶";
    for (const member of eligible) {
      for (const entry of member.entries) {
        entry.activity = activity;
        entry.locationId = locationId;
        entry.description = description;
      }
    }
    outings.push({
      householdId: household.id,
      homeBuildingId: household.homeBuildingId,
      venue,
      locationId,
      startMinute,
      endMinute,
      memberIds: eligible.map((member) => member.residentId),
    });
  }
  return outings;
}
