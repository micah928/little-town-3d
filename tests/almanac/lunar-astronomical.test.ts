/**
 * The astronomical path, checked against the sky and against the table it must
 * never contradict at the seam. 1101 is where the town starts, so it gets the
 * hardest assertions: every day of every lunar year 1101–1120 round-trips, and
 * every 冬至 has to land inside the eleventh month.
 */
import { describe, it, expect } from "vitest";
import {
  astronomicalLunarFor,
  lunarMonthsOfYear,
  winterSolsticeDay
} from "../../src/simulation/almanac/lunar-astronomical";
import { gregorianForLunar, lunarFor } from "../../src/simulation/almanac/lunar";
import { addDays, dayNumber, gregorianFromDayNumber } from "../../src/simulation/almanac/gregorian";
import { solarTermsOfYear } from "../../src/simulation/almanac/solar-terms";
import { DEFAULT_ALMANAC_SETTINGS, LUNAR_RANGE, LUNAR_UNAVAILABLE_REASON } from "../../src/simulation/almanac/almanac-types";
import type { GregorianDate, LunarDate } from "../../src/simulation/almanac/almanac-types";

function available(date: GregorianDate): Extract<LunarDate, { available: true }> {
  const lunar = lunarFor(date);
  if (!lunar.available) throw new Error(`expected a lunar date for ${date.year}-${date.month}-${date.day}`);
  return lunar;
}

function daysOfYear(year: number): GregorianDate[] {
  const days: GregorianDate[] = [];
  for (let date = { year, month: 1, day: 1 }; date.year === year; date = addDays(date, 1)) days.push(date);
  return days;
}

describe("astronomical lunisolar calendar", () => {
  it("dates the town's first spring in the twelfth month of 庚辰", () => {
    const anchor = available({ year: 1101, month: 2, day: 4 });
    expect(anchor).toMatchObject({
      year: 1100,
      month: 12,
      day: 27,
      isLeapMonth: false,
      yearLabel: "庚辰年",
      monthLabel: "腊月",
      dayLabel: "廿七"
    });

    const afterNewYear = available({ year: 1101, month: 2, day: 19 });
    expect(afterNewYear).toMatchObject({ year: 1101, month: 1, day: 13, yearLabel: "辛巳年" });

    expect(gregorianForLunar(1101, 1, 1, false)).toEqual({ year: 1101, month: 2, day: 7 });
  });

  it("runs 12 or 13 months of 29 or 30 days across 1101–1120", () => {
    let leapYears = 0;
    for (let year = 1101; year <= 1120; year += 1) {
      const months = lunarMonthsOfYear(year);
      expect([12, 13]).toContain(months.length);
      if (months.length === 13) leapYears += 1;

      let ordinal = 1;
      for (const [index, month] of months.entries()) {
        expect([29, 30]).toContain(month.days);
        if (month.isLeapMonth) {
          expect(month.month).toBe(ordinal - 1);
        } else {
          expect(month.month).toBe(ordinal);
          ordinal += 1;
        }
        const next = months[index + 1];
        if (next) expect(month.startDay + month.days).toBe(next.startDay);
        const first = gregorianFromDayNumber(month.startDay);
        const lunarFirst = available(first);
        expect(lunarFirst).toMatchObject({ year, month: month.month, day: 1, isLeapMonth: month.isLeapMonth });
        const last = gregorianFromDayNumber(month.startDay + month.days - 1);
        expect(available(last)).toMatchObject({ year, month: month.month, day: month.days, isLeapMonth: month.isLeapMonth });
      }
      expect(ordinal - 1).toBe(12);
    }
    // Seven leap years in twenty is the Metonic cycle showing through.
    expect(leapYears).toBe(7);
  });

  it("round-trips every day of every lunar year 1101–1120", () => {
    for (let year = 1101; year <= 1120; year += 1) {
      for (const date of daysOfYear(year)) {
        const lunar = available(date);
        expect(gregorianForLunar(lunar.year, lunar.month, lunar.day, lunar.isLeapMonth)).toEqual(date);
      }
    }
  });

  it("keeps every 冬至 inside the eleventh month, 1101–1120", () => {
    for (let year = 1101; year <= 1120; year += 1) {
      const solstice = gregorianFromDayNumber(winterSolsticeDay(year));
      expect(available(solstice).month).toBe(11);
      const term = solarTermsOfYear(year, DEFAULT_ALMANAC_SETTINGS).find((moment) => moment.term === "冬至");
      if (!term) throw new Error(`no 冬至 for ${year}`);
      expect(term.date).toEqual(solstice);
      expect(available(term.date).month).toBe(11);
    }
  });

  it("agrees with the verified table on every month start, never by more than a day", () => {
    const shifted: string[] = [];
    let exact = 0;
    let total = 0;
    for (let year = 1900; year <= 2100; year += 1) {
      for (const month of lunarMonthsOfYear(year)) {
        const fromTable = gregorianForLunar(month.year, month.month, 1, month.isLeapMonth);
        if (!fromTable) throw new Error(`the table lost ${month.year}/${month.month}`);
        const drift = dayNumber(fromTable) - month.startDay;
        total += 1;
        if (drift === 0) exact += 1;
        else {
          expect(Math.abs(drift)).toBe(1);
          shifted.push(`${month.year}/${month.month}${month.isLeapMonth ? "L" : ""}`);
        }
      }
    }
    expect(total).toBe(2486);
    expect(exact).toBe(2477);
    // Nine new moons fall within minutes of midnight, where a reconstruction and
    // the almanac's table may still pick different days. Nothing else differs.
    expect(shifted).toEqual([
      "1914/10",
      "1916/1",
      "1920/10",
      "1933/6",
      "1996/6",
      "1996/8",
      "2060/4",
      "2089/8",
      "2097/7"
    ]);
  });

  it("rediscovers the famous leap months without reading the table", () => {
    expect(astronomicalLunarFor({ year: 2024, month: 2, day: 10 })).toEqual({ year: 2024, month: 1, day: 1, isLeapMonth: false });
    expect(astronomicalLunarFor({ year: 2025, month: 1, day: 29 })).toEqual({ year: 2025, month: 1, day: 1, isLeapMonth: false });
    expect(astronomicalLunarFor({ year: 2020, month: 5, day: 23 })).toEqual({ year: 2020, month: 4, day: 1, isLeapMonth: true });
    expect(astronomicalLunarFor({ year: 2023, month: 3, day: 22 })).toEqual({ year: 2023, month: 2, day: 1, isLeapMonth: true });
    expect(astronomicalLunarFor({ year: 2033, month: 12, day: 22 })).toEqual({ year: 2033, month: 11, day: 1, isLeapMonth: true });
  });

  it("joins the table at 1900-01-31 without a hole or a gap", () => {
    expect(LUNAR_RANGE).toEqual({ firstYear: 1101, lastYear: 2100 });
    expect(available({ year: 1899, month: 12, day: 31 })).toMatchObject({ year: 1899, month: 11, day: 29, monthLabel: "冬月" });
    expect(available({ year: 1900, month: 1, day: 1 })).toMatchObject({ year: 1899, month: 12, day: 1, monthLabel: "腊月" });
    expect(available({ year: 1900, month: 1, day: 30 })).toMatchObject({ year: 1899, month: 12, day: 30, dayLabel: "三十" });
    expect(available({ year: 1900, month: 1, day: 31 })).toMatchObject({ year: 1900, month: 1, day: 1, monthLabel: "正月" });
    expect(astronomicalLunarFor({ year: 1900, month: 1, day: 31 })).toEqual({ year: 1900, month: 1, day: 1, isLeapMonth: false });
  });

  it("answers every sampled day of the astronomical era 1101–1899", () => {
    for (let year = 1101; year <= 1899; year += 1) {
      for (const date of [
        { year, month: 1, day: 1 },
        { year, month: 2, day: 28 },
        { year, month: 6, day: 15 },
        { year, month: 12, day: 31 }
      ]) {
        const lunar = available(date);
        expect(gregorianForLunar(lunar.year, lunar.month, lunar.day, lunar.isLeapMonth)).toEqual(date);
      }
    }
  });

  it("refuses the centuries it cannot compute instead of guessing", () => {
    const before = lunarFor({ year: 1100, month: 12, day: 31 });
    expect(before.available).toBe(false);
    if (!before.available) expect(before.reason).toBe(LUNAR_UNAVAILABLE_REASON);

    const after = lunarFor({ year: 2101, month: 1, day: 1 });
    expect(after.available).toBe(false);
    if (!after.available) expect(after.reason).toBe(LUNAR_UNAVAILABLE_REASON);

    const inside = available({ year: 1101, month: 1, day: 1 });
    expect(inside).toMatchObject({ year: 1100, month: 11, day: 23, monthLabel: "冬月" });
    expect(gregorianForLunar(1100, 11, 1, false)).toEqual({ year: 1100, month: 12, day: 10 });
    expect(gregorianForLunar(1099, 11, 1, false)).toBeNull();
    expect(gregorianForLunar(2101, 1, 1, false)).toBeNull();
  });
});
