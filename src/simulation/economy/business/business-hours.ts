import type { DailyTimeInterval } from "../../occupations/occupation-types";
import { openingStatus } from "../../occupations/business-types";

export type TimeState = "closed" | "closing" | "open";

/** Trading state implied by the clock alone; staff and stock are layered on top of it. */
export function timeStateFor(hours: DailyTimeInterval[], minuteOfDay: number): TimeState {
  const status = openingStatus(hours, minuteOfDay);
  if (status === "open") return "open";
  if (status === "closing") return "closing";
  return "closed";
}

export function minutesUntilOpen(hours: DailyTimeInterval[], minuteOfDay: number): number {
  let best = Number.POSITIVE_INFINITY;
  for (const interval of hours) {
    const diff = (interval.openMinute - minuteOfDay + 1440) % 1440;
    if (diff > 0 && diff < best) best = diff;
  }
  return best === Number.POSITIVE_INFINITY ? 0 : best;
}
