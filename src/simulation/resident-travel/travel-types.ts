import type { ActivityType } from "../schedules/activity-types";
import type { NavigationPath, PathFailureReason } from "../navigation/pathfinding-types";

/** One resident's next trip, already timed against the walk distance. */
export interface TravelPlan {
  residentId: string;
  fromLocationId: string;
  toLocationId: string;
  activity: ActivityType;
  /** Minute of day the schedule wants the resident on site. */
  targetMinuteOfDay: number;
  /** Minute of day the resident has to leave; derived, never read from the schedule. */
  departureMinuteOfDay: number;
  travelSeconds: number;
  path: NavigationPath;
  /** True when leaving on time is already impossible. */
  late: boolean;
}

export interface TravelBlocked {
  ok: false;
  residentId: string;
  fromLocationId: string;
  toLocationId: string;
  reason: PathFailureReason;
}

export type TravelPlanResult = { ok: true; plan: TravelPlan } | TravelBlocked;

export function travelMinutes(seconds: number): number {
  return seconds / 60;
}

/** Normalise a minute of day into [0, 1440). */
export function wrapMinute(minute: number): number {
  const day = 1440;
  return ((minute % day) + day) % day;
}

/** Signed minutes until target, choosing the nearest occurrence across midnight. */
export function minutesUntil(nowMinuteOfDay: number, targetMinuteOfDay: number): number {
  return wrapMinute(targetMinuteOfDay - nowMinuteOfDay);
}
