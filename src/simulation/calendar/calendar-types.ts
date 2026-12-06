import type { GregorianDate, LunarDate } from "../almanac/almanac-types";

/** Seasons of the year, in the order they open at 立春 / 立夏 / 立秋 / 立冬. */
export const SEASONS = ["spring", "summer", "autumn", "winter"] as const;
export type Season = (typeof SEASONS)[number];

export const SEASON_LABELS: Record<Season, string> = {
  spring: "春",
  summer: "夏",
  autumn: "秋",
  winter: "冬",
};

export const HOURS_PER_DAY = 24;
export const MINUTES_PER_HOUR = 60;
export const MINUTES_PER_DAY = HOURS_PER_DAY * MINUTES_PER_HOUR;

/**
 * The twenty-four solar terms, in the order they open inside one Gregorian year
 * (立春 falls in February, 大寒 in January of the next).
 */
export const SOLAR_TERMS = [
  "立春", "雨水", "惊蛰", "春分", "清明", "谷雨",
  "立夏", "小满", "芒种", "夏至", "小暑", "大暑",
  "立秋", "处暑", "白露", "秋分", "寒露", "霜降",
  "立冬", "小雪", "大雪", "冬至", "小寒", "大寒",
] as const;
export type SolarTerm = (typeof SOLAR_TERMS)[number];

/** The four terms that open a season; every season boundary is one of them. */
export const SEASON_OPENING_TERMS: readonly SolarTerm[] = ["立春", "立夏", "立秋", "立冬"];

/** 正月 … 腊月, the lunar month names. */
export const MONTH_LABELS = [
  "正月", "二月", "三月", "四月", "五月", "六月",
  "七月", "八月", "九月", "十月", "冬月", "腊月",
] as const;

/**
 * A civil date as the calendar layer exposes it.
 *
 * `month`/`day` carry the lunar date whenever the lunar calendar is known for
 * that year (which is the case for every year the town can reach), so a label
 * built from them reads as 正月初一. When it is not known they fall back to the
 * Gregorian month and day, and `lunar.available` is false with the reason.
 */
export interface CityCalendarDate {
  year: number;
  month: number;
  day: number;
  /** Days since the almanac anchor day, 0-based. */
  dayIndex: number;
  season: Season;
  /** 1-based day inside the current season. */
  seasonDay: number;
  /** Length of the current season, so the season bar knows its denominator. */
  seasonLength: number;
  /** 0 = 星期日. */
  weekday: number;
  /** The Gregorian date, always known. */
  gregorian: GregorianDate;
  /** The lunar date; `available: false` carries the reason shown to the player. */
  lunar: LunarDate;
  /** The term that spans this day. */
  term: SolarTerm;
  /** Set only on the first day a term covers. */
  solarTerm?: SolarTerm;
}

export type FestivalCategory = "seasonal" | "festival" | "religious";

export interface FestivalDisplayWindow {
  /** Day offset from the resolved observance date; 0 is the first night. */
  dayOffset: number;
  /** Minutes after local midnight. */
  startMinuteOfDay: number;
  durationMinutes: number;
}

export interface FestivalWindow {
  /** 0-based index in the occurrence. */
  index: number;
  /** 1-based night number, for 「第 X 夜」 labels. */
  night: number;
  startMinute: number;
  endMinute: number;
}

export interface FestivalDefinition {
  id: string;
  name: string;
  category: FestivalCategory;
  /** Lunar month (1 … 12) for a folk festival fixed by the moon. */
  month?: number;
  /** Lunar day for a folk festival; 30 with `lastDayOfMonth` means the last day. */
  day?: number;
  /** Resolve `day` against the real month length (除夕). */
  lastDayOfMonth?: boolean;
  /** A solar-term festival instead of a lunar one. */
  solarTerm?: SolarTerm;
  startMinuteOfDay: number;
  durationMinutes: number;
  preparationMinutes: number;
  /** Optional per-night display windows; one window from the fields above when omitted. */
  displayWindows?: readonly FestivalDisplayWindow[];
  description?: string;
}

export interface FestivalOccurrence {
  definition: FestivalDefinition;
  /** Gregorian year the observance opens in. */
  year: number;
  month: number;
  day: number;
  startDayIndex: number;
  /** First window start; kept for callers that only need the opening night. */
  startMinute: number;
  /** First window end; kept for callers that only need the opening night. */
  endMinute: number;
  /** Every display window of this observance, in chronological order. */
  windows: readonly FestivalWindow[];
  displayStartMinute: number;
  displayEndMinute: number;
  preparationStartMinute: number;
}

export type FestivalPhase = "upcoming" | "preparing" | "active";

export interface FestivalSnapshot {
  id: string;
  name: string;
  category: FestivalCategory;
  /** First window start; the opening night. */
  startMinute: number;
  /** First window end; the opening night. */
  endMinute: number;
  displayStartMinute: number;
  displayEndMinute: number;
  /** 0-based index of the active window, or the next one when between nights. */
  windowIndex: number;
  windowCount: number;
  windowStartMinute: number;
  windowEndMinute: number;
  phase: FestivalPhase;
  /** Minutes until the active/next window; 0 while inside one. */
  minutesUntilStart: number;
}

export interface CalendarSnapshot {
  date: CityCalendarDate;
  dateLabel: string;
  seasonLabel: string;
  termLabel?: string;
  nextFestival?: FestivalSnapshot;
  activeFestivals: FestivalSnapshot[];
}
