/**
 * Proleptic Gregorian arithmetic behind the 汴京 almanac.
 *
 * The simulation keeps one integer minute counter, so every date here is a pure
 * function of that counter and the configured anchor: no Date objects, no
 * timezone database, and a saved clock restores exactly the same date.
 */
import type { AlmanacSettings, GregorianDate, WeekdayIndex } from "./almanac-types";

const MINUTES_PER_DAY = 24 * 60;

const STEMS = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"] as const;
const BRANCHES = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"] as const;
const ZODIAC = ["鼠", "牛", "虎", "兔", "龙", "蛇", "马", "羊", "猴", "鸡", "狗", "猪"] as const;

/** Julian day number of a civil date; consecutive dates differ by exactly one. */
export function dayNumber(date: GregorianDate): number {
  const shift = Math.floor((14 - date.month) / 12);
  const year = date.year + 4800 - shift;
  const month = date.month + 12 * shift - 3;
  return (
    date.day +
    Math.floor((153 * month + 2) / 5) +
    365 * year +
    Math.floor(year / 4) -
    Math.floor(year / 100) +
    Math.floor(year / 400) -
    32045
  );
}

/** Inverse of `dayNumber`. */
export function gregorianFromDayNumber(day: number): GregorianDate {
  const a = day + 32044;
  const b = Math.floor((4 * a + 3) / 146097);
  const c = a - Math.floor((146097 * b) / 4);
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);
  return {
    year: 100 * b + d - 4800 + Math.floor(m / 10),
    month: m + 3 - 12 * Math.floor(m / 10),
    day: e - Math.floor((153 * m + 2) / 5) + 1
  };
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  if (month === 4 || month === 6 || month === 9 || month === 11) return 30;
  if (month >= 1 && month <= 12) return 31;
  return 0;
}

export function addDays(date: GregorianDate, days: number): GregorianDate {
  return gregorianFromDayNumber(dayNumber(date) + days);
}

/** Negative when `a` is earlier, positive when later, zero when the same day. */
export function compareGregorian(a: GregorianDate, b: GregorianDate): number {
  if (a.year !== b.year) return a.year - b.year;
  if (a.month !== b.month) return a.month - b.month;
  return a.day - b.day;
}

/** 0 = 日 … 6 = 六, taken from the real calendar so it can never claim a wrong one. */
export function weekdayOf(date: GregorianDate): WeekdayIndex {
  return ((((dayNumber(date) % 7) + 8) % 7) as WeekdayIndex);
}

export function gregorianFromMinute(
  totalMinutes: number,
  settings: AlmanacSettings
): { date: GregorianDate; minuteOfDay: number } {
  const dayOffset = Math.floor(totalMinutes / MINUTES_PER_DAY);
  return {
    date: addDays(settings.anchor, dayOffset),
    minuteOfDay: totalMinutes - dayOffset * MINUTES_PER_DAY
  };
}

/** Absolute simulation minute of a local date and minute of day; may be negative. */
export function minuteForGregorian(
  date: GregorianDate,
  minuteOfDay: number,
  settings: AlmanacSettings
): number {
  return (dayNumber(date) - dayNumber(settings.anchor)) * MINUTES_PER_DAY + minuteOfDay;
}

/** Sexagenary name of a year, e.g. 2024 → 甲辰; the cycle is continuous. */
export function ganzhiYear(year: number): string {
  const stem = (((year - 4) % 10) + 10) % 10;
  const branch = (((year - 4) % 12) + 12) % 12;
  return `${STEMS[stem]}${BRANCHES[branch]}`;
}

export function zodiacOf(year: number): string {
  return ZODIAC[(((year - 4) % 12) + 12) % 12];
}
