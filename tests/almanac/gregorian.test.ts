import { describe, it, expect } from "vitest";
import {
  addDays,
  compareGregorian,
  dayNumber,
  daysInMonth,
  ganzhiYear,
  gregorianFromDayNumber,
  gregorianFromMinute,
  isLeapYear,
  minuteForGregorian,
  weekdayOf,
  zodiacOf
} from "../../src/simulation/almanac/gregorian";
import { DEFAULT_ALMANAC_SETTINGS } from "../../src/simulation/almanac/almanac-types";

describe("gregorian calendar", () => {
  it("knows the leap-year rule", () => {
    expect(isLeapYear(2024)).toBe(true);
    expect(isLeapYear(2023)).toBe(false);
    expect(isLeapYear(2000)).toBe(true);
    expect(isLeapYear(1900)).toBe(false);
    expect(isLeapYear(2100)).toBe(false);
  });

  it("knows the length of every month", () => {
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(daysInMonth(2023, 2)).toBe(28);
    expect(daysInMonth(2024, 4)).toBe(30);
    expect(daysInMonth(2024, 12)).toBe(31);
  });

  it("counts days one at a time across month and year ends", () => {
    expect(addDays({ year: 2024, month: 2, day: 28 }, 1)).toEqual({ year: 2024, month: 2, day: 29 });
    expect(addDays({ year: 2023, month: 2, day: 28 }, 1)).toEqual({ year: 2023, month: 3, day: 1 });
    expect(addDays({ year: 2024, month: 12, day: 31 }, 1)).toEqual({ year: 2025, month: 1, day: 1 });
    expect(addDays({ year: 2024, month: 1, day: 1 }, -1)).toEqual({ year: 2023, month: 12, day: 31 });
    expect(addDays({ year: 1900, month: 1, day: 31 }, 0)).toEqual({ year: 1900, month: 1, day: 31 });
  });

  it("round-trips the day number", () => {
    const dates = [
      { year: 1101, month: 2, day: 4 },
      { year: 1900, month: 1, day: 31 },
      { year: 2024, month: 2, day: 29 },
      { year: 2100, month: 12, day: 31 }
    ];
    for (const date of dates) {
      expect(gregorianFromDayNumber(dayNumber(date))).toEqual(date);
    }
    expect(dayNumber({ year: 2024, month: 2, day: 11 }) - dayNumber({ year: 2024, month: 2, day: 10 })).toBe(1);
  });

  it("orders dates", () => {
    const early = { year: 2024, month: 2, day: 4 };
    const late = { year: 2024, month: 3, day: 1 };
    expect(compareGregorian(early, late)).toBeLessThan(0);
    expect(compareGregorian(late, early)).toBeGreaterThan(0);
    expect(compareGregorian(early, { ...early })).toBe(0);
  });

  it("names the real weekday", () => {
    // 2024-02-10 was a Saturday; 1970-01-01 a Thursday; 2000-01-01 a Saturday.
    expect(weekdayOf({ year: 2024, month: 2, day: 10 })).toBe(6);
    expect(weekdayOf({ year: 1970, month: 1, day: 1 })).toBe(4);
    expect(weekdayOf({ year: 2000, month: 1, day: 1 })).toBe(6);
    expect(weekdayOf({ year: 2024, month: 2, day: 11 })).toBe(0);
  });

  it("anchors minute 0 on the default anchor date", () => {
    const atZero = gregorianFromMinute(0, DEFAULT_ALMANAC_SETTINGS);
    expect(atZero.date).toEqual({ year: 1101, month: 2, day: 4 });
    expect(atZero.minuteOfDay).toBe(0);
    expect(minuteForGregorian(DEFAULT_ALMANAC_SETTINGS.anchor, 0, DEFAULT_ALMANAC_SETTINGS)).toBe(0);
  });

  it("keeps minutes 0…1439 inside the anchored day", () => {
    for (const totalMinutes of [-1441, -1440, -1, 0, 719, 1439, 1440, 1441, 1_000_000]) {
      const { date, minuteOfDay } = gregorianFromMinute(totalMinutes, DEFAULT_ALMANAC_SETTINGS);
      expect(minuteOfDay).toBeGreaterThanOrEqual(0);
      expect(minuteOfDay).toBeLessThan(1440);
      expect(minuteForGregorian(date, minuteOfDay, DEFAULT_ALMANAC_SETTINGS)).toBe(totalMinutes);
    }
  });

  it("places the day boundary correctly for negative minutes", () => {
    const beforeAnchor = gregorianFromMinute(-1, DEFAULT_ALMANAC_SETTINGS);
    expect(beforeAnchor.date).toEqual({ year: 1101, month: 2, day: 3 });
    expect(beforeAnchor.minuteOfDay).toBe(1439);
  });

  it("names sexagenary years and their animals", () => {
    expect(ganzhiYear(2024)).toBe("甲辰");
    expect(ganzhiYear(2025)).toBe("乙巳");
    expect(ganzhiYear(1900)).toBe("庚子");
    expect(zodiacOf(2024)).toBe("龙");
    expect(zodiacOf(2025)).toBe("蛇");
    expect(zodiacOf(2023)).toBe("兔");
    // The cycle repeats every sixty years.
    expect(ganzhiYear(1984)).toBe(ganzhiYear(2044));
  });
});
