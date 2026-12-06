import { describe, expect, it } from "vitest";
import { MINUTES_PER_DAY, SOLAR_TERMS } from "../../../src/simulation/calendar/calendar-types";
import {
  activeFestivalOccurrences,
  buildCalendarSnapshot,
  calendarDateAt,
  calendarDateFor,
  dayIndexFor,
  dayLabel,
  daysLeftInSeason,
  festivalDateInYear,
  festivalOccurrences,
  festivalPhaseAt,
  formatCalendarDate,
  gregorianAt,
  lunarForDate,
  nextFestivalOccurrence,
  seasonOfMonth,
  solarTermBeginsOn,
  solarTermOfDay,
} from "../../../src/simulation/calendar/calendar";
import { almanacAt } from "../../../src/simulation/almanac";
import { FESTIVALS, festivalById } from "../../../src/simulation/calendar/festival-catalog";
import { toSimulationTime } from "../../../src/simulation/clock/clock-types";
import { SimulationClock } from "../../../src/simulation/clock/simulation-clock";

const minuteAt = (year: number, month: number, day: number, minuteOfDay = 0): number =>
  dayIndexFor(year, month, day) * MINUTES_PER_DAY + minuteOfDay;

/** The lunar reading of a civil day, through the calendar's own projection. */
const lunarOf = (date: { year: number; month: number; day: number }) => lunarForDate(date);

describe("city calendar dates", () => {
  it("opens on 立春 1101-02-04 and walks real civil days", () => {
    expect(calendarDateFor(0)).toMatchObject({
      year: 1101,
      season: "spring",
      seasonDay: 1,
      seasonLength: 92,
      weekday: 1,
      term: "立春",
      solarTerm: "立春",
      gregorian: { year: 1101, month: 2, day: 4 },
    });
    expect(calendarDateFor(1).gregorian).toEqual({ year: 1101, month: 2, day: 5 });
    expect(calendarDateFor(1).solarTerm).toBeUndefined();
    // 1101 and 1102 are common years, so the anniversary is day 365, not 360.
    expect(calendarDateFor(365).gregorian).toEqual({ year: 1102, month: 2, day: 4 });
    expect(calendarDateFor(365)).toMatchObject({ season: "spring", seasonDay: 1, term: "立春" });
    expect(gregorianAt(365)).toEqual({ year: 1102, month: 2, day: 4 });
    expect(dayIndexFor(1102, 2, 4)).toBe(365);
    expect(dayIndexFor(1101, 5, 6)).toBe(91);
  });

  it("converts absolute minutes without drifting, including the last minute of a day", () => {
    expect(calendarDateAt(0)).toEqual(calendarDateFor(0));
    expect(calendarDateAt(MINUTES_PER_DAY - 1)).toEqual(calendarDateFor(0));
    expect(calendarDateAt(MINUTES_PER_DAY)).toEqual(calendarDateFor(1));
    expect(toSimulationTime(minuteAt(1101, 3, 4, 9 * 60 + 30)).calendar).toEqual(
      calendarDateFor(dayIndexFor(1101, 3, 4)),
    );
  });

  it("counts a season from the term that opens it to the term that closes it", () => {
    expect([12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(seasonOfMonth)).toEqual([
      "winter",
      "winter",
      "winter",
      "spring",
      "spring",
      "spring",
      "summer",
      "summer",
      "summer",
      "autumn",
      "autumn",
      "autumn",
    ]);
    for (let day = 0; day < 730; day++) {
      const date = calendarDateFor(day);
      expect(date.seasonDay).toBeGreaterThanOrEqual(1);
      expect(date.seasonDay).toBeLessThanOrEqual(date.seasonLength);
      expect(daysLeftInSeason(date)).toBe(date.seasonLength - date.seasonDay);
    }
    expect(daysLeftInSeason(calendarDateFor(0))).toBe(91);
    expect(daysLeftInSeason(calendarDateFor(88))).toBe(3);
  });

  it("carries the real lunar day beside the civil one", () => {
    const date = calendarDateFor(0);
    const lunar = lunarOf(date.gregorian);
    expect(date.lunar).toEqual(lunar);
    if (date.lunar.available) {
      expect(date.month).toBe(date.lunar.month);
      expect(date.day).toBe(date.lunar.day);
      expect(formatCalendarDate(date)).toBe(`1101 年 ${date.lunar.monthLabel}${date.lunar.dayLabel}`);
    } else {
      expect(date.month).toBe(date.gregorian.month);
      expect(date.day).toBe(date.gregorian.day);
      expect(formatCalendarDate(date)).toBe(`1101 年 ${date.gregorian.month} 月 ${date.gregorian.day} 日`);
    }
    expect(dayLabel(1)).toBe("初一");
    expect(dayLabel(10)).toBe("初十");
    expect(dayLabel(11)).toBe("十一");
    expect(dayLabel(20)).toBe("二十");
    expect(dayLabel(21)).toBe("廿一");
    expect(dayLabel(30)).toBe("三十");
  });
});

describe("solar terms", () => {
  it("starts all twenty-four terms once across the civil year", () => {
    const beginnings: string[] = [];
    for (let day = 0; day < 365; day++) {
      if (solarTermBeginsOn(day)) beginnings.push(solarTermOfDay(day));
    }
    expect(beginnings).toHaveLength(SOLAR_TERMS.length);
    expect(new Set(beginnings).size).toBe(SOLAR_TERMS.length);
    expect(beginnings[0]).toBe("立春");
    expect(beginnings[beginnings.length - 1]).toBe("大寒");
    expect(solarTermBeginsOn(0)).toBe(true);
    expect(solarTermOfDay(0)).toBe("立春");
    expect(solarTermBeginsOn(15)).toBe(true);
    expect(solarTermOfDay(15)).toBe("雨水");
    expect(solarTermBeginsOn(16)).toBe(false);
    expect(solarTermOfDay(16)).toBe("雨水");
    expect(calendarDateFor(0).solarTerm).toBe("立春");
    expect(calendarDateFor(1).solarTerm).toBeUndefined();
  });
});

describe("festival catalog", () => {
  it("resolves every observance to a real day of the civil year", () => {
    expect(FESTIVALS.length).toBeGreaterThanOrEqual(12);
    expect(new Set(FESTIVALS.map((f) => f.id)).size).toBe(FESTIVALS.length);
    for (const festival of FESTIVALS) {
      const date = festivalDateInYear(festival, 1101);
      expect(date).not.toBeNull();
      expect(date!.month).toBeGreaterThanOrEqual(1);
      expect(date!.month).toBeLessThanOrEqual(12);
      expect(date!.day).toBeGreaterThanOrEqual(1);
      expect(date!.day).toBeLessThanOrEqual(31);
      expect(festival.durationMinutes).toBeGreaterThan(0);
      expect(festival.preparationMinutes).toBeGreaterThan(0);
    }
    expect(festivalById("lantern-festival")).toMatchObject({ month: 1, day: 15 });
    expect(festivalById("dragon-boat")).toMatchObject({ month: 5, day: 5 });
    expect(festivalById("qingming")).toMatchObject({ solarTerm: "清明" });
  });

  it("puts the solar-term festivals on the term and the lunar ones on the moon", () => {
    const startOfSpring = festivalDateInYear(festivalById("start-of-spring")!, 1101);
    expect(startOfSpring).toEqual({ year: 1101, month: 2, day: 4 });
    const qingming = festivalDateInYear(festivalById("qingming")!, 1101);
    expect(qingming).toEqual({ year: 1101, month: 4, day: 6 });
    const newYear = festivalDateInYear(festivalById("new-year")!, 1101);
    expect(newYear).not.toBeNull();
    expect(lunarOf(newYear!)).toMatchObject({ available: true, monthLabel: "正月", dayLabel: "初一" });
    const lantern = festivalDateInYear(festivalById("lantern-festival")!, 1101);
    expect(lunarOf(lantern!)).toMatchObject({ available: true, monthLabel: "正月", dayLabel: "十五" });
  });

  it("runs a lantern festival over midnight for five consecutive nights", () => {
    const lantern = festivalById("lantern-festival")!;
    const [occurrence] = festivalOccurrences([lantern], 1101);
    const date = festivalDateInYear(lantern, 1101)!;
    expect(occurrence.windows).toHaveLength(5);
    expect(occurrence.startMinute).toBe(
      dayIndexFor(date.year, date.month, date.day) * MINUTES_PER_DAY + lantern.startMinuteOfDay,
    );
    expect(occurrence.endMinute - occurrence.startMinute).toBe(lantern.durationMinutes);
    const [first, second, , , last] = occurrence.windows;
    expect(second.startMinute - first.startMinute).toBe(MINUTES_PER_DAY);
    expect(last.startMinute - first.startMinute).toBe(4 * MINUTES_PER_DAY);
    expect(first.endMinute).toBe(first.startMinute + lantern.durationMinutes);
    expect(calendarDateAt(first.endMinute).dayIndex).toBe(calendarDateAt(first.startMinute).dayIndex + 1);
    expect(occurrence.displayStartMinute).toBe(first.startMinute);
    expect(occurrence.displayEndMinute).toBe(last.endMinute);

    expect(festivalPhaseAt(occurrence, first.startMinute - 1)).toBe("preparing");
    expect(festivalPhaseAt(occurrence, first.startMinute)).toBe("active");
    // The first night has ended, but the observance has four more nights.
    expect(festivalPhaseAt(occurrence, first.endMinute)).toBe("preparing");
    expect(festivalPhaseAt(occurrence, second.startMinute + 60)).toBe("active");
    expect(festivalPhaseAt(occurrence, last.endMinute)).toBe("ended");
    expect(activeFestivalOccurrences([lantern], first.startMinute + 60).map((o) => o.definition.id)).toEqual([
      "lantern-festival",
    ]);
    expect(activeFestivalOccurrences([lantern], first.endMinute + 60)).toEqual([]);
    expect(activeFestivalOccurrences([lantern], second.startMinute + 60).map((o) => o.definition.id)).toEqual([
      "lantern-festival",
    ]);

    const secondNight = buildCalendarSnapshot(second.startMinute + 60);
    expect(secondNight.activeFestivals[0]).toMatchObject({
      id: "lantern-festival",
      windowIndex: 1,
      windowCount: 5,
      windowStartMinute: second.startMinute,
    });
  });

  it("always finds the next observance ahead of now, across the new year boundary", () => {
    const probes = [0, MINUTES_PER_DAY, 40 * MINUTES_PER_DAY, 200 * MINUTES_PER_DAY, 364 * MINUTES_PER_DAY];
    for (const minute of probes) {
      const next = nextFestivalOccurrence(FESTIVALS, minute + 6 * 60);
      expect(next).not.toBeNull();
      expect(next!.startMinute).toBeGreaterThan(minute + 6 * 60);
      expect(next!.endMinute).toBeGreaterThan(next!.startMinute);
    }
    const yearEnd = nextFestivalOccurrence(FESTIVALS, minuteAt(1101, 2, 4, 0));
    expect(yearEnd).not.toBeNull();
    const lastMinute = nextFestivalOccurrence(FESTIVALS, minuteAt(1101, 12, 31, 23 * 60 + 59));
    expect(lastMinute).not.toBeNull();
    expect(lastMinute!.startMinute).toBeGreaterThan(minuteAt(1101, 12, 31, 23 * 60 + 59));
  });
});

describe("calendar snapshot", () => {
  it("reports the date, the season, the running term and the next observance", () => {
    const snapshot = buildCalendarSnapshot(minuteAt(1101, 2, 5, 12 * 60));
    expect(snapshot.date).toMatchObject({ year: 1101, season: "spring", term: "立春" });
    expect(snapshot.seasonLabel).toBe("春");
    expect(snapshot.termLabel).toBe("立春");
    expect(snapshot.dateLabel).toMatch(/^[\u4e00-\u9fff]+$/);
    expect(snapshot.nextFestival?.startMinute).toBeGreaterThan(minuteAt(1101, 2, 5, 12 * 60));
    expect(["upcoming", "preparing"]).toContain(snapshot.nextFestival?.phase);
  });

  it("marks the observance as preparing, then active, then gone", () => {
    const lantern = festivalById("lantern-festival")!;
    const [occurrence] = festivalOccurrences([lantern], 1101);
    const before = buildCalendarSnapshot(occurrence.preparationStartMinute + 60, [lantern]);
    expect(before.nextFestival).toMatchObject({ id: "lantern-festival", phase: "preparing" });
    const during = buildCalendarSnapshot(occurrence.startMinute + 60, [lantern]);
    expect(during.activeFestivals.map((f) => f.id)).toEqual(["lantern-festival"]);
    expect(during.activeFestivals[0].phase).toBe("active");
    const after = buildCalendarSnapshot(occurrence.endMinute + 60, [lantern]);
    expect(after.activeFestivals).toEqual([]);
  });

  it("is deterministic and follows the clock minute by minute", () => {
    const start = minuteAt(1101, 5, 15, 17 * 60);
    expect(buildCalendarSnapshot(start)).toEqual(buildCalendarSnapshot(start));
    const clock = new SimulationClock({ startMinuteOfDay: 0 });
    clock.fastForward(start);
    expect(clock.time.calendar).toEqual(calendarDateFor(dayIndexFor(1101, 5, 15)));
    clock.stepMinutes(60 * 8);
    expect(clock.time.calendar?.dayIndex).toBe(dayIndexFor(1101, 5, 16));
    expect(clock.snapshot().calendar).toEqual(clock.time.calendar);
  });

  it("carries one moon phase from the lunar month into the almanac", () => {
    let newMoon: ReturnType<typeof almanacAt> | undefined;
    let fullMoon: ReturnType<typeof almanacAt> | undefined;
    let waning: ReturnType<typeof almanacAt> | undefined;
    for (let day = 0; day < 450 && !(newMoon && fullMoon && waning); day++) {
      const almanac = almanacAt(day * MINUTES_PER_DAY + 12 * 60);
      if (!almanac.lunar.available) continue;
      if (almanac.lunar.day === 1 && !newMoon) newMoon = almanac;
      if (almanac.lunar.day === 15 && !fullMoon) fullMoon = almanac;
      if (almanac.lunar.day === 22 && !waning) waning = almanac;
    }
    expect(Math.min(newMoon!.moon.phase, 1 - newMoon!.moon.phase)).toBeLessThan(0.04);
    expect(fullMoon!.moon.illumination).toBeGreaterThan(0.9);
    expect(waning!.moon.waxing).toBe(false);
    expect(waning!.moon.illumination).toBeLessThan(fullMoon!.moon.illumination);
  });
});
