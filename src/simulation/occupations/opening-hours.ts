import type { Business, Workplace } from "./business-types";
import type { DailySchedule } from "../schedules/schedule-types";

const WORK_ACTIVITIES = new Set(["working", "selling", "crafting", "transporting_goods"]);
const MARGIN = 15;

/**
 * A shop's hours are the hours somebody is actually standing behind the counter.
 * Templates and per-resident jitter decide the shifts, so deriving the interval
 * from the roster keeps the two consistent instead of restating it twice.
 */
export function alignOpeningHours(
  businesses: Business[],
  workplaces: Workplace[],
  schedules: DailySchedule[]
): void {
  const scheduleByResident = new Map(schedules.map((schedule) => [schedule.residentId, schedule] as const));
  const businessByBuilding = new Map(businesses.map((business) => [business.buildingId, business] as const));

  for (const workplace of workplaces) {
    if (workplace.staffIds.length === 0) continue;
    let openMinute = Number.POSITIVE_INFINITY;
    let closeMinute = Number.NEGATIVE_INFINITY;
    for (const staffId of workplace.staffIds) {
      const schedule = scheduleByResident.get(staffId);
      if (!schedule) continue;
      for (const entry of schedule.entries) {
        if (!WORK_ACTIVITIES.has(entry.activity)) continue;
        if (entry.locationId !== workplace.locationId) continue;
        openMinute = Math.min(openMinute, entry.startMinute);
        closeMinute = Math.max(closeMinute, entry.endMinute);
      }
    }
    if (!Number.isFinite(openMinute) || !Number.isFinite(closeMinute) || closeMinute <= openMinute) continue;
    const hours = [
      {
        openMinute: Math.max(0, openMinute - MARGIN),
        closeMinute: Math.min(1440, closeMinute + MARGIN),
      },
    ];
    workplace.openingHours = hours;
    const business = workplace.buildingId ? businessByBuilding.get(workplace.buildingId) : undefined;
    if (business) business.openingHours = hours;
  }
}
