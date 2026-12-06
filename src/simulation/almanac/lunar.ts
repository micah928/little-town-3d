/**
 * The historical lunisolar calendar, 1101–2100, in two paths that never mix.
 *
 * 1900–2100 reads `LUNAR_INFO`, the verified per-year bit table: the low four
 * bits are the leap month number (0 = none), bit 16 says whether that leap
 * month has 30 days, and bits 15…4 are the twelve ordinary months (1 = 30 days,
 * 0 = 29). Every day the table covers is answered by the table and by nothing
 * else, so a table correction can never be overruled by arithmetic.
 *
 * Before 1900 the table has nothing to say, and borrowing another era's table
 * would be inventing a date: 900 years is not a whole number of 19-year cycles,
 * so the borrowed month can sit one month off the sky. Those centuries fall back
 * to `lunar-astronomical.ts`, which computes the 朔 and the 中气 directly.
 * Outside 1101–2100 both paths refuse and the caller shows the refusal.
 */
import type { GregorianDate, LunarDate } from "./almanac-types";
import { LUNAR_RANGE, LUNAR_UNAVAILABLE_REASON } from "./almanac-types";
import { dayNumber, ganzhiYear, gregorianFromDayNumber } from "./gregorian";
import { astronomicalGregorianForLunar, astronomicalLunarFor } from "./lunar-astronomical";

/** The table's own span — deliberately not `LUNAR_RANGE`, which now starts in 1101. */
const TABLE_FIRST_YEAR = 1900;
const TABLE_LAST_YEAR = 2100;

export const LUNAR_MONTH_LABELS: readonly string[] = [
  "正月",
  "二月",
  "三月",
  "四月",
  "五月",
  "六月",
  "七月",
  "八月",
  "九月",
  "十月",
  "冬月",
  "腊月",
];

const LUNAR_INFO: readonly number[] = [
  0x04bd8,0x04ae0,0x0a570,0x054d5,0x0d260,0x0d950,0x16554,0x056a0,0x09ad0,0x055d2,
  0x04ae0,0x0a5b6,0x0a4d0,0x0d250,0x1d255,0x0b540,0x0d6a0,0x0ada2,0x095b0,0x14977,
  0x04970,0x0a4b0,0x0b4b5,0x06a50,0x06d40,0x1ab54,0x02b60,0x09570,0x052f2,0x04970,
  0x06566,0x0d4a0,0x0ea50,0x06e95,0x05ad0,0x02b60,0x186e3,0x092e0,0x1c8d7,0x0c950,
  0x0d4a0,0x1d8a6,0x0b550,0x056a0,0x1a5b4,0x025d0,0x092d0,0x0d2b2,0x0a950,0x0b557,
  0x06ca0,0x0b550,0x15355,0x04da0,0x0a5b0,0x14573,0x052b0,0x0a9a8,0x0e950,0x06aa0,
  0x0aea6,0x0ab50,0x04b60,0x0aae4,0x0a570,0x05260,0x0f263,0x0d950,0x05b57,0x056a0,
  0x096d0,0x04dd5,0x04ad0,0x0a4d0,0x0d4d4,0x0d250,0x0d558,0x0b540,0x0b6a0,0x195a6,
  0x095b0,0x049b0,0x0a974,0x0a4b0,0x0b27a,0x06a50,0x06d40,0x0af46,0x0ab60,0x09570,
  0x04af5,0x04970,0x064b0,0x074a3,0x0ea50,0x06b58,0x055c0,0x0ab60,0x096d5,0x092e0,
  0x0c960,0x0d954,0x0d4a0,0x0da50,0x07552,0x056a0,0x0abb7,0x025d0,0x092d0,0x0cab5,
  0x0a950,0x0b4a0,0x0baa4,0x0ad50,0x055d9,0x04ba0,0x0a5b0,0x15176,0x052b0,0x0a930,
  0x07954,0x06aa0,0x0ad50,0x05b52,0x04b60,0x0a6e6,0x0a4e0,0x0d260,0x0ea65,0x0d530,
  0x05aa0,0x076a3,0x096d0,0x04afb,0x04ad0,0x0a4d0,0x1d0b6,0x0d250,0x0d520,0x0dd45,
  0x0b5a0,0x056d0,0x055b2,0x049b0,0x0a577,0x0a4b0,0x0aa50,0x1b255,0x06d20,0x0ada0,
  0x14b63,0x09370,0x049f8,0x04970,0x064b0,0x168a6,0x0ea50,0x06b20,0x1a6c4,0x0aae0,
  0x0a2e0,0x0d2e3,0x0c960,0x0d557,0x0d4a0,0x0da50,0x05d55,0x056a0,0x0a6d0,0x055d4,
  0x052d0,0x0a9b8,0x0a950,0x0b4a0,0x0b6a6,0x0ad50,0x055a0,0x0aba4,0x0a5b0,0x052b0,
  0x0b273,0x06930,0x07337,0x06aa0,0x0ad50,0x14b55,0x04b60,0x0a570,0x054e4,0x0d160,
  0x0e968,0x0d520,0x0daa0,0x16aa6,0x056d0,0x04ae0,0x0a9d4,0x0a2d0,0x0d150,0x0f252,
  0x0d520
];

/** 1900 正月初一 — the first day the table can describe. */
const LUNAR_EPOCH_DAY = dayNumber({ year: 1900, month: 1, day: 31 });

const DAY_DIGITS = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十"] as const;

function leapMonthOf(year: number): number {
  return LUNAR_INFO[year - TABLE_FIRST_YEAR] & 0xf;
}

function leapMonthDays(year: number): number {
  if (leapMonthOf(year) === 0) return 0;
  return (LUNAR_INFO[year - TABLE_FIRST_YEAR] & 0x10000) === 0 ? 29 : 30;
}

function monthDays(year: number, month: number): number {
  return (LUNAR_INFO[year - TABLE_FIRST_YEAR] & (0x10000 >> month)) === 0 ? 29 : 30;
}

function yearDays(year: number): number {
  let total = 0;
  for (let month = 1; month <= 12; month += 1) total += monthDays(year, month);
  return total + leapMonthDays(year);
}

/** 「初一」…「三十」. */
export function lunarDayLabel(day: number): string {
  if (day < 1 || day > 30 || !Number.isInteger(day)) return `${day}`;
  if (day === 20) return "二十";
  if (day === 30) return "三十";
  if (day <= 10) return `初${DAY_DIGITS[day - 1]}`;
  if (day < 20) return `十${DAY_DIGITS[day - 11]}`;
  return `廿${DAY_DIGITS[day - 21]}`;
}

/** Where a day sits in the lunisolar calendar, before the shared labels go on. */
interface LunarPosition {
  year: number;
  month: number;
  day: number;
  isLeapMonth: boolean;
}

const UNAVAILABLE: LunarDate = { available: false, reason: LUNAR_UNAVAILABLE_REASON };

function assembleLunarDate(position: LunarPosition): LunarDate {
  const { year, month, day, isLeapMonth } = position;
  return {
    available: true,
    year,
    month,
    day,
    isLeapMonth,
    yearLabel: `${ganzhiYear(year)}年`,
    monthLabel: `${isLeapMonth ? "闰" : ""}${LUNAR_MONTH_LABELS[month - 1]}`,
    dayLabel: lunarDayLabel(day)
  };
}

/** The table's answer for a day inside its span, or null when it has no answer. */
function tablePositionOf(date: GregorianDate): LunarPosition | null {
  const offset = dayNumber(date) - LUNAR_EPOCH_DAY;
  if (offset < 0) return null;

  let year = TABLE_FIRST_YEAR;
  let remaining = offset;
  while (year <= TABLE_LAST_YEAR) {
    const days = yearDays(year);
    if (remaining < days) break;
    remaining -= days;
    year += 1;
  }
  if (year > TABLE_LAST_YEAR) return null;

  const leap = leapMonthOf(year);
  let month = 1;
  let isLeapMonth = false;
  for (;;) {
    const days = isLeapMonth ? leapMonthDays(year) : monthDays(year, month);
    if (remaining < days) break;
    remaining -= days;
    if (leap > 0 && month === leap && !isLeapMonth) {
      isLeapMonth = true;
    } else {
      isLeapMonth = false;
      month += 1;
    }
  }

  return { year, month, day: remaining + 1, isLeapMonth };
}

/** Either the real lunisolar date or an explicit refusal to guess one. */
export function lunarFor(date: GregorianDate): LunarDate {
  if (date.year < LUNAR_RANGE.firstYear || date.year > LUNAR_RANGE.lastYear) return UNAVAILABLE;
  // The table owns its span; the sky owns the centuries before it. This line
  // is the whole dispatch: a non-null table answer is final.
  const fromTable = tablePositionOf(date);
  if (fromTable) return assembleLunarDate(fromTable);
  const astronomical = astronomicalLunarFor(date);
  return astronomical ? assembleLunarDate(astronomical) : UNAVAILABLE;
}

/** The table's answer for a lunar date inside its span, or null when none exists. */
function tableGregorianForLunar(
  year: number,
  month: number,
  day: number,
  isLeapMonth: boolean
): GregorianDate | null {
  const leap = leapMonthOf(year);
  if (isLeapMonth && leap !== month) return null;
  const limit = isLeapMonth ? leapMonthDays(year) : monthDays(year, month);
  if (day < 1 || day > limit) return null;

  let offset = 0;
  for (let previous = TABLE_FIRST_YEAR; previous < year; previous += 1) offset += yearDays(previous);
  for (let previous = 1; previous < month; previous += 1) {
    offset += monthDays(year, previous);
    if (leap === previous) offset += leapMonthDays(year);
  }
  if (isLeapMonth) offset += monthDays(year, month);
  offset += day - 1;
  return gregorianFromDayNumber(LUNAR_EPOCH_DAY + offset);
}

/** The Gregorian day a lunisolar date falls on, or null when it cannot exist. */
export function gregorianForLunar(
  year: number,
  month: number,
  day: number,
  isLeapMonth: boolean
): GregorianDate | null {
  if (month < 1 || month > 12) return null;
  if (year >= TABLE_FIRST_YEAR && year <= TABLE_LAST_YEAR) return tableGregorianForLunar(year, month, day, isLeapMonth);
  // 1100 is reachable: the first days of January 1101 still belong to it.
  if (year < LUNAR_RANGE.firstYear - 1 || year > LUNAR_RANGE.lastYear) return null;
  return astronomicalGregorianForLunar(year, month, day, isLeapMonth);
}
