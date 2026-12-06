/**
 * The 汴京 almanac — real Gregorian dates, the historical lunisolar calendar,
 * the twenty-four solar terms and sunrise/sunset for 汴京 at 34.797°N / 114.307°E,
 * all derived from the one absolute minute counter the clock already keeps.
 *
 * The shape below is the frozen seam between three owners:
 *   - gregorian.ts / lunar.ts / solar-terms.ts / sun-times.ts / bianjing-almanac.ts
 *     implement the computation (pure, no DOM, no three.js);
 *   - the simulation runtime stores one `AlmanacSnapshot` per snapshot;
 *   - the bottom board renders it and nothing else.
 *
 * Honesty rule (design brief 4.1): 1900–2100 read from the verified lunar table;
 * 1101–1899 are reconstructed (new moon + 中气置闰, Meeus low precision), so they
 * carry a ±1 day bound rather than a table entry. Outside LUNAR_RANGE
 * `lunar.available` is false and the UI says so — no date is ever invented to fill
 * a row.
 */
import type { Season, SolarTerm } from "../calendar/calendar-types";

export interface GregorianDate {
  /** Full year, e.g. 1101. */
  year: number;
  /** 1 … 12. */
  month: number;
  /** 1 … 31. */
  day: number;
}

/** 0 = 日, 1 = 一 … 6 = 六. */
export type WeekdayIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** Either a real lunisolar date or an explicit refusal to guess one. */
export type LunarDate =
  | {
      available: true;
      year: number;
      /** 1 … 12 — the ordinal month, not counting the leap month. */
      month: number;
      day: number;
      /** True inside a 闰月, which repeats the month number above. */
      isLeapMonth: boolean;
      /** 「甲辰年」. */
      yearLabel: string;
      /** 「三月」 or 「闰二月」. */
      monthLabel: string;
      /** 「初七」 / 「十五」 / 「廿三」. */
      dayLabel: string;
    }
  | {
      available: false;
      /** 「农历不可用（超出可算范围）」 — shown verbatim, never replaced by a guess. */
      reason: string;
    };

export interface SunTimes {
  /** Minutes after 汴京 00:00, rounded to the minute. */
  sunrise: number;
  sunset: number;
  /** sunrise … sunset, used by the lighting rig. */
  daylightMinutes: number;
}

export interface SolarTermMoment {
  term: SolarTerm;
  /** The 汴京 calendar day on which the term begins. */
  date: GregorianDate;
  /** Absolute simulation minute of that day's 00:00, for jumping the clock. */
  startMinute: number;
}

/** Where a term stands relative to one day. */
export interface SolarTermState {
  /** The term spanning today. */
  term: SolarTerm;
  startedOn: GregorianDate;
  /** 0 on the day the term begins. */
  daysIntoTerm: number;
  /** The next term to begin, after `term`. */
  next: SolarTermMoment;
}

/** One instant of the moon, from the same 朔 series the lunar calendar uses. */
export interface MoonState {
  /** 0 = 朔, 0.5 = 望, approaching 1 = 晦. */
  phase: number;
  /** 0 … 1 fraction of the disc lit by the sun. */
  illumination: number;
  /** True from 朔 to 望. */
  waxing: boolean;
}

/** Everything the bottom board needs, and nothing it does not. */
export interface AlmanacSnapshot {
  /** 汴京 wall-clock date of the current minute. */
  date: GregorianDate;
  weekday: WeekdayIndex;
  /** 「甲辰」 — the sexagenary year name. */
  ganzhiYear: string;
  /** 「龙」. */
  zodiac: string;
  lunar: LunarDate;
  term: SolarTerm;
  termStartedOn: GregorianDate;
  daysIntoTerm: number;
  nextTerm: SolarTermMoment;
  sun: SunTimes;
  moon: MoonState;
  season: Season;
  /** 1-based day inside the season; the season turns on 立春/立夏/立秋/立冬. */
  seasonDay: number;
}

/**
 * Where simulation minute 0 sits on the real calendar, and which wall clock the
 * city keeps. The anchor is a date, not a weekday: weekday comes from the real
 * calendar so the board can never claim the wrong one.
 */
export interface AlmanacSettings {
  anchor: GregorianDate;
  /** Minutes east of UTC; 汴京 is UTC+8. */
  utcOffsetMinutes: number;
}

export const BIANJING_LATITUDE = 34.797;
export const BIANJING_LONGITUDE = 114.307;
export const BIANJING_UTC_OFFSET_MINUTES = 8 * 60;

/** Day 1 opens at 立春 1101-02-04 00:00, so a new town starts in spring. */
export const DEFAULT_ALMANAC_ANCHOR: GregorianDate = { year: 1101, month: 2, day: 4 };

export const DEFAULT_ALMANAC_SETTINGS: AlmanacSettings = {
  anchor: DEFAULT_ALMANAC_ANCHOR,
  utcOffsetMinutes: BIANJING_UTC_OFFSET_MINUTES,
};

/**
 * The span the almanac will name a lunisolar date for: 1900–2100 from the
 * verified table, 1101–1899 computed from the 朔 and the 中气. Outside it the
 * board shows the refusal below rather than a guess.
 */
export const LUNAR_RANGE = { firstYear: 1101, lastYear: 2100 } as const;

export const LUNAR_UNAVAILABLE_REASON = "农历不可用（超出可算范围）";

/** How the clock knows where its minutes come from. */
export type ClockMode = "historical" | "realtime";

/** The two wall clocks the board can keep; sunrise/sunset are always 汴京. */
export type TimeZoneChoice = "bianjing" | "local";

export interface ClockSettings {
  mode: ClockMode;
  timeZone: TimeZoneChoice;
  almanac: AlmanacSettings;
}
