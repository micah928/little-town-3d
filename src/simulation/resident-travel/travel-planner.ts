import type { PathQuery } from "../navigation/path-query";
import { buildNavigationPath } from "../navigation/route-builder";
import type { ActivityType } from "../schedules/activity-types";
import type { TravelPlanResult } from "./travel-types";
import { travelMinutes, wrapMinute } from "./travel-types";

export interface TravelPlanInput {
  residentId: string;
  fromLocationId: string;
  toLocationId: string;
  fromNodeId: string;
  toNodeId: string;
  activity: ActivityType;
  /** Minute of day the next schedule block starts. */
  targetMinuteOfDay: number;
  /** Current minute of day, used to flag an already-late departure. */
  nowMinuteOfDay: number;
  /** Metres per second for this resident. */
  speed: number;
}

/**
 * Turn a schedule boundary into a route plus a departure time. The departure is
 * back-calculated from the real walk distance: a 8-minute walk to an 08:00 shift
 * leaves at 07:52. The schedule itself is never rewritten.
 */
export function planTravel(input: TravelPlanInput, query: PathQuery): TravelPlanResult {
  const result = query.find(input.fromNodeId, input.toNodeId);
  if (!result.ok) {
    return {
      ok: false,
      residentId: input.residentId,
      fromLocationId: input.fromLocationId,
      toLocationId: input.toLocationId,
      reason: result.reason,
    };
  }

  const path = buildNavigationPath(result, {
    residentId: input.residentId,
    startLocationId: input.fromLocationId,
    targetLocationId: input.toLocationId,
    speed: input.speed,
  });

  const minutes = travelMinutes(path.estimatedTravelSeconds);
  const departureMinuteOfDay = wrapMinute(input.targetMinuteOfDay - minutes);
  // A target already in the past leaves no time at all: wrapping it would turn
  // "we are late" into a full day of headroom and hide the late flag.
  const remaining = Math.max(0, Math.min(1440, input.targetMinuteOfDay - input.nowMinuteOfDay));
  return {
    ok: true,
    plan: {
      residentId: input.residentId,
      fromLocationId: input.fromLocationId,
      toLocationId: input.toLocationId,
      activity: input.activity,
      targetMinuteOfDay: wrapMinute(input.targetMinuteOfDay),
      departureMinuteOfDay,
      travelSeconds: path.estimatedTravelSeconds,
      path,
      late: minutes > remaining,
    },
  };
}
