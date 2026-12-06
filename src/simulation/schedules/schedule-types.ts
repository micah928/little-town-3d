import type { ActivityType } from "./activity-types";

/** Where a template points before it is bound to a concrete town id. */
export type LocationSlot =
  | "home"
  | "workplace"
  | "market"
  | "teahouse"
  | "restaurant"
  | "riverside"
  | "park"
  | "school"
  | "temple"
  | "neighbor";

export interface TemplateEntry {
  activity: ActivityType;
  location: LocationSlot;
  description: string;
}

export interface ScheduleTemplate {
  id: string;
  label: string;
  /** Ordered, contiguous, day-relative; first starts at 0, last ends at 1440. */
  blocks: { startMinute: number; endMinute: number; entry: TemplateEntry }[];
}

export interface ScheduleEntry {
  id: string;
  /** Inclusive lower bound, minutes of day. */
  startMinute: number;
  /** Exclusive upper bound, minutes of day. */
  endMinute: number;
  activity: ActivityType;
  locationId: string;
  description: string;
}

export interface DailySchedule {
  id: string;
  residentId: string;
  entries: ScheduleEntry[];
}

export function entryAt(schedule: DailySchedule, minuteOfDay: number): ScheduleEntry {
  const minute = ((minuteOfDay % 1440) + 1440) % 1440;
  const found = schedule.entries.find((e) => minute >= e.startMinute && minute < e.endMinute);
  return found ?? schedule.entries[schedule.entries.length - 1];
}

export function nextEntry(schedule: DailySchedule, minuteOfDay: number): ScheduleEntry {
  const minute = ((minuteOfDay % 1440) + 1440) % 1440;
  const index = schedule.entries.findIndex((e) => minute >= e.startMinute && minute < e.endMinute);
  if (index < 0) return schedule.entries[0];
  return schedule.entries[(index + 1) % schedule.entries.length];
}
