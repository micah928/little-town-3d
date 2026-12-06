import {
  DEFAULT_ALMANAC_SETTINGS,
  type ClockSettings,
  type GregorianDate,
} from "../almanac/almanac-types";
import { HOURS_PER_DAY, MINUTES_PER_DAY, MINUTES_PER_HOUR, type CityCalendarDate } from "../calendar/calendar-types";
import { calendarDateFor, dayIndexFor } from "../calendar/calendar";

export { HOURS_PER_DAY, MINUTES_PER_DAY, MINUTES_PER_HOUR };

/** Simulation time as the UI and the schedule system see it. Day is 1-based. */
export interface SimulationTime {
  day: number;
  hour: number;
  minute: number;
  /** Minutes since 00:00 of the current day, [0, 1440). */
  minuteOfDay: number;
  /** Accumulated simulation minutes since the start of day 1, 00:00. */
  totalMinutes: number;
  /** Year, month, day, season and solar term derived from `totalMinutes`. */
  calendar?: CityCalendarDate;
}

/** Speeds offered by the clock bar; x1 means one simulated minute per real second. */
export const CLOCK_SPEEDS = [1, 2, 5, 10, 30, 60] as const;
export type ClockSpeed = (typeof CLOCK_SPEEDS)[number];

/** A town opens on day 1 at 10:00, when the streets and markets are already busy. */
export const DEFAULT_START_MINUTE_OF_DAY = 10 * MINUTES_PER_HOUR;

/** Longest real-time slice the controller is allowed to feed in one frame. */
export const MAX_FRAME_DELTA_MS = 250;

export function clampMinuteOfDay(minute: number): number {
  if (!Number.isFinite(minute)) return DEFAULT_START_MINUTE_OF_DAY;
  return Math.min(MINUTES_PER_DAY - 1, Math.max(0, Math.floor(minute)));
}

/** Split an absolute minute count into the display shape. */
export function toSimulationTime(totalMinutes: number): SimulationTime {
  const safe = Math.max(0, Math.floor(totalMinutes));
  const minuteOfDay = safe % MINUTES_PER_DAY;
  const dayIndex = Math.floor(safe / MINUTES_PER_DAY);
  return {
    day: dayIndex + 1,
    hour: Math.floor(minuteOfDay / MINUTES_PER_HOUR),
    minute: minuteOfDay % MINUTES_PER_HOUR,
    minuteOfDay,
    totalMinutes: safe,
    calendar: calendarDateFor(dayIndex),
  };
}

/** Minutes inside the day, [0, 1440); a non-finite count reads as midnight. */
export function minuteOfDayOf(totalMinutes: number): number {
  if (!Number.isFinite(totalMinutes)) return 0;
  const minute = Math.floor(totalMinutes) % MINUTES_PER_DAY;
  return minute < 0 ? minute + MINUTES_PER_DAY : minute;
}

/** The UI's only clock formatter: HH:MM for a minute count or a minute of day. */
export function formatMinuteOfDay(totalMinutes: number): string {
  const minuteOfDay = minuteOfDayOf(totalMinutes);
  const hour = Math.floor(minuteOfDay / MINUTES_PER_HOUR);
  return `${String(hour).padStart(2, "0")}:${String(minuteOfDay % MINUTES_PER_HOUR).padStart(2, "0")}`;
}

export function formatClockTime(time: SimulationTime): string {
  return formatMinuteOfDay(time.minuteOfDay);
}

/** A town opens on the historical calendar and only follows the wall clock on request. */
export const DEFAULT_CLOCK_SETTINGS: ClockSettings = {
  mode: "historical",
  timeZone: "bianjing",
  almanac: DEFAULT_ALMANAC_SETTINGS,
};

/** Minutes east of UTC for the wall clock the player chose. */
export function utcOffsetFor(settings: ClockSettings, at: Date): number {
  if (settings.timeZone === "bianjing") return settings.almanac.utcOffsetMinutes;
  return -at.getTimezoneOffset();
}

/**
 * The absolute simulation minute a wall clock reading maps to. Both time zones
 * are reduced to one offset, so the rest of the city never has to know which
 * clock the player picked.
 */
export function totalMinutesForWallClock(at: Date, settings: ClockSettings): number {
  const shifted = new Date(at.getTime() + utcOffsetFor(settings, at) * 60_000);
  const gregorian: GregorianDate = {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
  const minuteOfDay = shifted.getUTCHours() * MINUTES_PER_HOUR + shifted.getUTCMinutes();
  const days = dayIndexFor(gregorian.year, gregorian.month, gregorian.day, settings.almanac);
  return days * MINUTES_PER_DAY + minuteOfDay;
}

export function formatDay(day: number): string {
  return String(day).padStart(2, "0");
}
