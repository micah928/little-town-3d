import { describe, it, expect } from "vitest";
import { solarTermsOfYear, termStateAt } from "../../src/simulation/almanac/solar-terms";
import { sunTimesOf } from "../../src/simulation/almanac/sun-times";
import { almanacAt, seasonOfTermIndex } from "../../src/simulation/almanac/bianjing-almanac";
import { addDays, dayNumber, minuteForGregorian, weekdayOf } from "../../src/simulation/almanac/gregorian";
import { DEFAULT_ALMANAC_SETTINGS, LUNAR_UNAVAILABLE_REASON } from "../../src/simulation/almanac/almanac-types";
import { SOLAR_TERMS } from "../../src/simulation/calendar/calendar-types";
import type { GregorianDate, SolarTermMoment } from "../../src/simulation/almanac/almanac-types";
import type { SolarTerm } from "../../src/simulation/calendar/calendar-types";

const SETTINGS = DEFAULT_ALMANAC_SETTINGS;

function termDate(terms: SolarTermMoment[], term: SolarTerm): GregorianDate {
  const found = terms.find((entry) => entry.term === term);
  if (!found) throw new Error(`missing ${term}`);
  return found.date;
}

function dayOfTerms(date: GregorianDate, minuteOfDay: number): number {
  return minuteForGregorian(date, minuteOfDay, SETTINGS);
}

describe("solar terms", () => {
  it("puts the 2024 terms on their historical days", () => {
    const terms = solarTermsOfYear(2024, SETTINGS);
    expect(termDate(terms, "立春")).toEqual({ year: 2024, month: 2, day: 4 });
    expect(termDate(terms, "春分")).toEqual({ year: 2024, month: 3, day: 20 });
    expect(termDate(terms, "清明")).toEqual({ year: 2024, month: 4, day: 4 });
    expect(termDate(terms, "夏至")).toEqual({ year: 2024, month: 6, day: 21 });
    expect(termDate(terms, "秋分")).toEqual({ year: 2024, month: 9, day: 22 });
    expect(termDate(terms, "冬至")).toEqual({ year: 2024, month: 12, day: 21 });
  });

  it("returns the twenty-four terms in order, starting at 立春", () => {
    const terms = solarTermsOfYear(2024, SETTINGS);
    expect(terms).toHaveLength(24);
    expect(terms.map((entry) => entry.term)).toEqual([...SOLAR_TERMS]);
    expect(terms[0].term).toBe("立春");
    expect(terms[23].term).toBe("大寒");
    // startMinute is that day's 00:00 on the absolute clock.
    expect(terms[0].startMinute).toBe(dayOfTerms(terms[0].date, 0));
    expect(terms[23].startMinute).toBe(dayOfTerms(terms[23].date, 0));
  });

  it("keeps every year between 1901 and 2100 strictly increasing with 14–16 day gaps", () => {
    for (let year = 1901; year <= 2100; year += 1) {
      const terms = solarTermsOfYear(year, SETTINGS);
      expect(terms).toHaveLength(24);
      for (let index = 0; index < terms.length - 1; index += 1) {
        const gap = dayNumber(terms[index + 1].date) - dayNumber(terms[index].date);
        expect(gap).toBeGreaterThanOrEqual(14);
        expect(gap).toBeLessThanOrEqual(16);
      }
    }
    // The first term of a year always falls in February, the last in January.
    for (const year of [1900, 1901, 2100]) {
      const terms = solarTermsOfYear(year, SETTINGS);
      expect(terms).toHaveLength(24);
      expect(terms[0].date.month).toBe(2);
      expect(terms[23].date.month).toBe(1);
      expect(terms[23].date.year).toBe(year + 1);
    }
  });

  it("reports the term spanning a day, and the next one after it", () => {
    const terms = solarTermsOfYear(2024, SETTINGS);
    const onStart = termStateAt({ year: 2024, month: 2, day: 4 }, SETTINGS);
    expect(onStart.term).toBe("立春");
    expect(onStart.startedOn).toEqual({ year: 2024, month: 2, day: 4 });
    expect(onStart.daysIntoTerm).toBe(0);
    expect(onStart.next.term).toBe("雨水");
    expect(onStart.next.date).toEqual(termDate(terms, "雨水"));

    const midTerm = termStateAt({ year: 2024, month: 2, day: 11 }, SETTINGS);
    expect(midTerm.term).toBe("立春");
    expect(midTerm.daysIntoTerm).toBe(7);
    expect(midTerm.next.term).toBe("雨水");

    // A year end still knows which term follows it.
    const yearEnd = termStateAt({ year: 2100, month: 12, day: 31 }, SETTINGS);
    expect(yearEnd.next.term).toBe("小寒");
    expect(yearEnd.next.date.year).toBe(2101);
  });

  it("maps term indexes onto the four seasons", () => {
    const seasons = [0, 5, 6, 11, 12, 17, 18, 23].map((index) => seasonOfTermIndex(index));
    expect(seasons).toEqual(["spring", "spring", "summer", "summer", "autumn", "autumn", "winter", "winter"]);
  });
});

describe("sunrise and sunset over 汴京", () => {
  const longest = sunTimesOf({ year: 2024, month: 6, day: 21 });
  const shortest = sunTimesOf({ year: 2024, month: 12, day: 21 });
  const equinox = sunTimesOf({ year: 2024, month: 3, day: 20 });

  it("gives the solstice and equinox daylight measured for 34.797°N / 114.307°E", () => {
    expect(Math.abs(longest.daylightMinutes - 860)).toBeLessThanOrEqual(12);
    expect(Math.abs(shortest.daylightMinutes - 578)).toBeLessThanOrEqual(12);
    expect(Math.abs(equinox.daylightMinutes - 726)).toBeLessThanOrEqual(12);
  });

  it("keeps sunrise, sunset and daylight consistent", () => {
    for (const sun of [longest, shortest, equinox]) {
      expect(sun.sunrise).toBeGreaterThan(240);
      expect(sun.sunset).toBeLessThan(1260);
      expect(sun.sunrise + sun.daylightMinutes).toBe(sun.sunset);
      expect(Number.isInteger(sun.sunrise)).toBe(true);
      expect(Number.isInteger(sun.sunset)).toBe(true);
    }
    // Summer days are longer than winter days, and the year never loses the sun.
    expect(longest.daylightMinutes).toBeGreaterThan(equinox.daylightMinutes);
    expect(equinox.daylightMinutes).toBeGreaterThan(shortest.daylightMinutes);
  });

  it("stays sane on every day of a year", () => {
    for (let date = { year: 2024, month: 1, day: 1 }; date.year === 2024; date = addDays(date, 1)) {
      const sun = sunTimesOf(date);
      expect(sun.daylightMinutes).toBeGreaterThan(500);
      expect(sun.daylightMinutes).toBeLessThan(900);
      expect(sun.sunrise).toBeGreaterThanOrEqual(0);
      expect(sun.sunset).toBeLessThanOrEqual(1440);
      expect(sun.sunrise + sun.daylightMinutes).toBe(sun.sunset);
    }
  });
});

describe("almanac snapshots", () => {
  it("opens the town on 立春 1101-02-04 at minute 0", () => {
    const snapshot = almanacAt(0);
    expect(snapshot.date).toEqual({ year: 1101, month: 2, day: 4 });
    expect(snapshot.term).toBe("立春");
    expect(snapshot.termStartedOn).toEqual({ year: 1101, month: 2, day: 4 });
    expect(snapshot.daysIntoTerm).toBe(0);
    expect(snapshot.season).toBe("spring");
    expect(snapshot.seasonDay).toBe(1);
    expect(snapshot.nextTerm.term).toBe("雨水");
    // 立春 1101-02-04 falls in the twelfth lunar month that still belongs to lunar year 1100,
    // so the sexagenary year is 庚辰 (dragon) and the month is 腊月.
    expect(snapshot.lunar).toEqual({
      available: true,
      year: 1100,
      month: 12,
      day: 27,
      isLeapMonth: false,
      yearLabel: "庚辰年",
      monthLabel: "腊月",
      dayLabel: "廿七",
    });
    expect(snapshot.ganzhiYear).toBe("庚辰");
    expect(snapshot.zodiac).toBe("龙");
    expect(snapshot.weekday).toBe(weekdayOf(snapshot.date));
    expect(snapshot.sun.sunrise).toBeLessThan(snapshot.sun.sunset);
  });

  it("agrees with the day-granularity helpers on a 2024 day", () => {
    const date = { year: 2024, month: 2, day: 10 };
    const snapshot = almanacAt(dayOfTerms(date, 9 * 60 + 30));
    expect(snapshot.date).toEqual(date);
    expect(snapshot.weekday).toBe(6);
    expect(snapshot.lunar.available).toBe(true);
    if (snapshot.lunar.available) {
      expect(snapshot.lunar.month).toBe(1);
      expect(snapshot.lunar.day).toBe(1);
      expect(snapshot.lunar.yearLabel).toBe("甲辰年");
    }
    expect(snapshot.ganzhiYear).toBe("甲辰");
    expect(snapshot.zodiac).toBe("龙");
    expect(snapshot.term).toBe("立春");
    expect(snapshot.daysIntoTerm).toBe(6);
    expect(snapshot.season).toBe("spring");
    expect(snapshot.seasonDay).toBe(7);
    expect(snapshot.sun.sunrise).toBeLessThan(snapshot.sun.sunset);
  });

  it("turns the season on 立春, 立夏, 立秋 and 立冬", () => {
    const expected: Array<[SolarTerm, string]> = [
      ["立春", "spring"],
      ["立夏", "summer"],
      ["立秋", "autumn"],
      ["立冬", "winter"]
    ];
    const terms = solarTermsOfYear(2024, SETTINGS);
    for (const [term, season] of expected) {
      const snapshot = almanacAt(dayOfTerms(termDate(terms, term), 12 * 60));
      expect(snapshot.term).toBe(term);
      expect(snapshot.season).toBe(season);
      expect(snapshot.seasonDay).toBe(1);
      expect(snapshot.daysIntoTerm).toBe(0);
    }
    // January still belongs to the winter that began the previous 立冬.
    const midWinter = almanacAt(dayOfTerms({ year: 2025, month: 1, day: 10 }, 12 * 60));
    expect(midWinter.season).toBe("winter");
    expect(midWinter.seasonDay).toBeGreaterThan(60);
  });

  it("reuses a solved year but keys it by the clock anchor", () => {
    const terms = solarTermsOfYear(2024, SETTINGS);
    expect(solarTermsOfYear(2024, SETTINGS)).toBe(terms);
    const shifted = { ...SETTINGS, anchor: { year: 1102, month: 2, day: 4 } };
    const other = solarTermsOfYear(2024, shifted);
    expect(other).not.toBe(terms);
    expect(other[0].date).toEqual(terms[0].date);
    expect(other[0].startMinute).not.toBe(terms[0].startMinute);
  });

  it("keeps the board filled in past the lunar table", () => {
    const snapshot = almanacAt(dayOfTerms({ year: 2101, month: 1, day: 5 }, 12 * 60));
    expect(snapshot.lunar.available).toBe(false);
    if (!snapshot.lunar.available) expect(snapshot.lunar.reason).toBe(LUNAR_UNAVAILABLE_REASON);
    expect(snapshot.season).toBe("winter");
    expect(snapshot.term).toBe("小寒");
    expect(snapshot.ganzhiYear).toHaveLength(2);
    expect(snapshot.sun.daylightMinutes).toBeGreaterThan(0);
  });
});
