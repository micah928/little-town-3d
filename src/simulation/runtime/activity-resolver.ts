import type { Resident } from "../residents/resident-types";
import { entryAt, nextEntry, type DailySchedule } from "../schedules/schedule-types";
import type { ResolvedActivity, ResidentNavigationRequest, ResidentRuntimeState, TravelState } from "./runtime-types";
import { MINUTES_PER_DAY } from "../clock/clock-types";

/**
 * Resolve where a resident should be at a given absolute minute.
 *
 * Stage 3 never moves anything: the resident is reported at the location of the
 * previous schedule block, and any block elsewhere becomes a navigation request.
 * Phase 4 consumes the request and only then sets travelState to "arrived".
 */
export function resolveActivity(resident: Resident, schedule: DailySchedule, totalMinutes: number): ResolvedActivity {
  const minuteOfDay = ((totalMinutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const entry = entryAt(schedule, minuteOfDay);
  const next = nextEntry(schedule, minuteOfDay);
  const index = schedule.entries.findIndex((e) => e.id === entry.id);
  const previous = index > 0 ? schedule.entries[index - 1] : schedule.entries[schedule.entries.length - 1];

  const samePlace = previous.locationId === entry.locationId;
  const travelState: TravelState = samePlace
    ? entry.locationId === resident.homeBuildingId
      ? "not-required"
      : "arrived"
    : "pending-navigation";
  const currentLocationId = samePlace ? entry.locationId : previous.locationId;

  const state: ResidentRuntimeState = {
    residentId: resident.id,
    currentActivity: entry.activity,
    currentLocationId,
    destinationLocationId: entry.locationId,
    activeScheduleEntryId: entry.id,
    nextActivity: next.activity,
    nextActivityTime: next.startMinute,
    travelState,
    lastUpdatedAt: totalMinutes,
  };
  return { entry, next, previous, state };
}

export function navigationRequestFor(state: ResidentRuntimeState, totalMinutes: number): ResidentNavigationRequest | null {
  if (state.travelState !== "pending-navigation") return null;
  if (state.currentLocationId === state.destinationLocationId) return null;
  return {
    residentId: state.residentId,
    fromLocationId: state.currentLocationId,
    toLocationId: state.destinationLocationId,
    requestedAt: totalMinutes,
  };
}

export function isHomeActivity(state: ResidentRuntimeState, homeBuildingId: string): boolean {
  return state.destinationLocationId === homeBuildingId;
}
