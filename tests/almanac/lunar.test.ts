import { describe, it, expect } from "vitest";
import {
  LUNAR_MONTH_LABELS,
  gregorianForLunar,
  lunarDayLabel,
  lunarFor
} from "../../src/simulation/almanac/lunar";
import { addDays, compareGregorian } from "../../src/simulation/almanac/gregorian";
import { LUNAR_UNAVAILABLE_REASON } from "../../src/simulation/almanac/almanac-types";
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

describe("lunar calendar", () => {
  it("puts 2024-02-10 on 正月初一 of 甲辰, the year of the dragon", () => {
    const lunar = available({ year: 2024, month: 2, day: 10 });
    expect(lunar.year).toBe(2024);
    expect(lunar.month).toBe(1);
    expect(lunar.day).toBe(1);
    expect(lunar.isLeapMonth).toBe(false);
    expect(lunar.yearLabel).toBe("甲辰年");
    expect(lunar.monthLabel).toBe("正月");
    expect(lunar.dayLabel).toBe("初一");
  });

  it("puts 2025-01-29 on 正月初一", () => {
    const lunar = available({ year: 2025, month: 1, day: 29 });
    expect(lunar.year).toBe(2025);
    expect(lunar.month).toBe(1);
    expect(lunar.day).toBe(1);
    expect(lunar.isLeapMonth).toBe(false);
    expect(lunar.yearLabel).toBe("乙巳年");
    expect(lunar.dayLabel).toBe("初一");
  });

  it("finds the 闰二月 of 2023 by scanning the whole year", () => {
    const leapDays = daysOfYear(2023)
      .map((date) => ({ date, lunar: lunarFor(date) }))
      .filter((entry): entry is { date: GregorianDate; lunar: Extract<LunarDate, { available: true }> } => {
        return entry.lunar.available && entry.lunar.isLeapMonth;
      });
    expect(leapDays.length).toBe(29);
    expect(new Set(leapDays.map((entry) => entry.lunar.month))).toEqual(new Set([2]));
    expect(leapDays[0].date).toEqual({ year: 2023, month: 3, day: 22 });
    expect(leapDays[0].lunar.monthLabel).toBe("闰二月");
    expect(leapDays[0].lunar.dayLabel).toBe("初一");
  });

  it("handles the leap months of 2020 and 2033", () => {
    const leapFourth = available({ year: 2020, month: 5, day: 23 });
    expect(leapFourth.isLeapMonth).toBe(true);
    expect(leapFourth.month).toBe(4);
    expect(leapFourth.day).toBe(1);
    // 2033 is the famous 闰冬月 (leap eleventh month) year.
    const leapEleventh = available({ year: 2033, month: 12, day: 22 });
    expect(leapEleventh.isLeapMonth).toBe(true);
    expect(leapEleventh.month).toBe(11);
    expect(leapEleventh.day).toBe(1);
    expect(leapEleventh.monthLabel).toBe("闰冬月");
  });

  it("starts the table at 1900-01-31", () => {
    const lunar = available({ year: 1900, month: 1, day: 31 });
    expect(lunar.year).toBe(1900);
    expect(lunar.month).toBe(1);
    expect(lunar.day).toBe(1);
    expect(lunar.isLeapMonth).toBe(false);
  });

  it("covers 1101 through 2100 and refuses everything outside it", () => {
    expect(lunarFor({ year: 1900, month: 12, day: 31 }).available).toBe(true);
    expect(lunarFor({ year: 2100, month: 12, day: 31 }).available).toBe(true);

    // December 1899 sits before the table but inside the astronomical era.
    const before = lunarFor({ year: 1899, month: 12, day: 31 });
    expect(before).toMatchObject({ available: true, year: 1899, month: 11, day: 29 });

    const beforeRange = lunarFor({ year: 1100, month: 12, day: 31 });
    expect(beforeRange.available).toBe(false);
    if (!beforeRange.available) expect(beforeRange.reason).toBe(LUNAR_UNAVAILABLE_REASON);

    const after = lunarFor({ year: 2101, month: 1, day: 1 });
    expect(after.available).toBe(false);
    if (!after.available) expect(after.reason).toBe(LUNAR_UNAVAILABLE_REASON);

    // The day before the table opens is computed, not refused: it is the last
    // day of the twelfth month, so the seam has neither a hole nor a gap.
    const dayBefore = lunarFor({ year: 1900, month: 1, day: 30 });
    expect(dayBefore).toMatchObject({ available: true, year: 1899, month: 12, day: 30, monthLabel: "腊月", dayLabel: "三十" });
  });

  it("labels every day of a lunar month", () => {
    expect(lunarDayLabel(1)).toBe("初一");
    expect(lunarDayLabel(10)).toBe("初十");
    expect(lunarDayLabel(11)).toBe("十一");
    expect(lunarDayLabel(19)).toBe("十九");
    expect(lunarDayLabel(20)).toBe("二十");
    expect(lunarDayLabel(21)).toBe("廿一");
    expect(lunarDayLabel(29)).toBe("廿九");
    expect(lunarDayLabel(30)).toBe("三十");
  });

  it("names the twelve months from 正月 to 腊月", () => {
    expect(LUNAR_MONTH_LABELS).toHaveLength(12);
    expect(LUNAR_MONTH_LABELS[0]).toBe("正月");
    expect(LUNAR_MONTH_LABELS[10]).toBe("冬月");
    expect(LUNAR_MONTH_LABELS[11]).toBe("腊月");
  });

  it("maps a lunar date back to its Gregorian day", () => {
    expect(gregorianForLunar(2024, 1, 1, false)).toEqual({ year: 2024, month: 2, day: 10 });
    expect(gregorianForLunar(2023, 2, 1, true)).toEqual({ year: 2023, month: 3, day: 22 });
    expect(gregorianForLunar(1900, 1, 1, false)).toEqual({ year: 1900, month: 1, day: 31 });
  });

  it("rejects impossible lunar dates instead of inventing them", () => {
    expect(gregorianForLunar(2024, 1, 1, true)).toBeNull();
    expect(gregorianForLunar(2024, 13, 1, false)).toBeNull();
    expect(gregorianForLunar(2024, 1, 31, false)).toBeNull();
    expect(gregorianForLunar(1899, 11, 29, false)).toEqual({ year: 1899, month: 12, day: 31 });
    expect(gregorianForLunar(1899, 12, 1, false)).toEqual({ year: 1900, month: 1, day: 1 });
    expect(gregorianForLunar(1099, 1, 1, false)).toBeNull();
    expect(gregorianForLunar(2101, 1, 1, false)).toBeNull();
  });

  it("round-trips every day of 2024", () => {
    for (const date of daysOfYear(2024)) {
      const lunar = available(date);
      expect(gregorianForLunar(lunar.year, lunar.month, lunar.day, lunar.isLeapMonth)).toEqual(date);
    }
  });

  it("round-trips sampled days across the whole table", () => {
    let date: GregorianDate = { year: 1900, month: 1, day: 31 };
    const end: GregorianDate = { year: 2100, month: 12, day: 31 };
    while (compareGregorian(date, end) <= 0) {
      const lunar = available(date);
      expect(gregorianForLunar(lunar.year, lunar.month, lunar.day, lunar.isLeapMonth)).toEqual(date);
      date = addDays(date, 977);
    }
  });
});
