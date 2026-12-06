import { OCCUPATIONS_BY_ID } from "../occupations/occupation-definitions";
import type { LocationIndex } from "../locations";
import type { Resident } from "../residents/resident-types";
import type { DailySchedule } from "./schedule-types";

/** Activities that must sit inside the opening hours of the place they happen at. */
const WORK_ACTIVITIES = new Set(["working", "selling", "crafting", "transporting_goods"]);

export interface ScheduleIssue {
  scheduleId: string;
  entryId?: string;
  message: string;
}

/** Coverage, ordering and referential checks for one resident's day. */
export function validateSchedule(schedule: DailySchedule, locations: LocationIndex): ScheduleIssue[] {
  const issues: ScheduleIssue[] = [];
  const push = (message: string, entryId?: string) => issues.push({ scheduleId: schedule.id, entryId, message });

  if (schedule.entries.length === 0) {
    push("schedule has no entries");
    return issues;
  }
  if (schedule.entries[0].startMinute !== 0) push(`first entry starts at ${schedule.entries[0].startMinute}, expected 0`);
  const last = schedule.entries[schedule.entries.length - 1];
  if (last.endMinute !== 1440) push(`last entry ends at ${last.endMinute}, expected 1440`);

  schedule.entries.forEach((entry, index) => {
    if (!Number.isInteger(entry.startMinute) || !Number.isInteger(entry.endMinute)) {
      push("non-integer boundary", entry.id);
    }
    if (entry.startMinute < 0 || entry.endMinute > 1440) push("boundary outside the day", entry.id);
    if (entry.endMinute <= entry.startMinute) push("empty or inverted interval", entry.id);
    if (!locations.byId.has(entry.locationId)) push(`unknown location ${entry.locationId}`, entry.id);
    const previous = schedule.entries[index - 1];
    if (previous && previous.endMinute !== entry.startMinute) {
      push(`gap or overlap after ${previous.id}`, entry.id);
    }
  });
  return issues;
}

export interface WorkHoursIssue {
  residentId: string;
  message: string;
}

/** A working block must fall inside the post's own opening hours. */
export function validateWorkAgainstOpeningHours(
  resident: Resident,
  schedule: DailySchedule,
  openMinute: number,
  closeMinute: number
): WorkHoursIssue[] {
  const issues: WorkHoursIssue[] = [];
  for (const entry of schedule.entries) {
    if (!WORK_ACTIVITIES.has(entry.activity)) continue;
    if (entry.startMinute < openMinute || entry.endMinute > closeMinute) {
      issues.push({
        residentId: resident.id,
        message: `${entry.activity} ${entry.startMinute}-${entry.endMinute} outside ${openMinute}-${closeMinute}`,
      });
    }
  }
  return issues;
}

export function validateSchedules(schedules: DailySchedule[], locations: LocationIndex): {
  valid: boolean;
  issues: ScheduleIssue[];
} {
  const issues = schedules.flatMap((schedule) => validateSchedule(schedule, locations));
  return { valid: issues.length === 0, issues };
}

export function scheduleTemplateOf(resident: Resident): string {
  return (resident.occupationId ? OCCUPATIONS_BY_ID.get(resident.occupationId)?.dailyScheduleTemplateId : undefined) ?? "ordinary";
}
