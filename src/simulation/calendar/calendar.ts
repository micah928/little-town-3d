import { almanacAt, gregorianForLunar, lunarFor, solarTermsOfYear } from "../almanac";
import {
  DEFAULT_ALMANAC_SETTINGS,
  type AlmanacSettings,
  type GregorianDate,
  type LunarDate,
} from "../almanac/almanac-types";
import {
  MINUTES_PER_DAY,
  MONTH_LABELS,
  SEASON_LABELS,
  SEASON_OPENING_TERMS,
  type CalendarSnapshot,
  type CityCalendarDate,
  type FestivalDefinition,
  type FestivalOccurrence,
  type FestivalPhase,
  type FestivalSnapshot,
  type FestivalWindow,
  type Season,
  type SolarTerm,
} from "./calendar-types";
import { FESTIVALS } from "./festival-catalog";

const DAY_DIGITS = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];
const WEEKDAY_LABELS = ["日", "一", "二", "三", "四", "五", "六"];


function mod(value: number, span: number): number {
  return ((value % span) + span) % span;
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInGregorianMonth(year: number, month: number): number {
  const spans = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return spans[Math.min(12, Math.max(1, Math.floor(month))) - 1];
}

/** Days since 1970-01-01, proleptic Gregorian. */
export function civilDayNumber(year: number, month: number, day: number): number {
  const y = Math.floor(year);
  const m = Math.min(12, Math.max(1, Math.floor(month)));
  const shiftedYear = m <= 2 ? y - 1 : y;
  const era = Math.floor(shiftedYear / 400);
  const yearOfEra = shiftedYear - era * 400;
  const monthPrime = (m + 9) % 12;
  const dayOfYear = Math.floor((153 * monthPrime + 2) / 5) + Math.floor(day) - 1;
  const dayOfEra = yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146097 + dayOfEra - 719468;
}

export function civilFromDayNumber(dayNumber: number): GregorianDate {
  const shifted = Math.floor(dayNumber) + 719468;
  const era = Math.floor(shifted / 146097);
  const dayOfEra = shifted - era * 146097;
  const yearOfEra = Math.floor(
    (dayOfEra - Math.floor(dayOfEra / 1460) + Math.floor(dayOfEra / 36524) - Math.floor(dayOfEra / 146096)) / 365,
  );
  const year = yearOfEra + era * 400;
  const dayOfYear = dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const monthPrime = Math.floor((5 * dayOfYear + 2) / 153);
  const day = dayOfYear - Math.floor((153 * monthPrime + 2) / 5) + 1;
  const month = monthPrime < 10 ? monthPrime + 3 : monthPrime - 9;
  return { year: month <= 2 ? year + 1 : year, month, day };
}

function anchorDayNumber(settings: AlmanacSettings): number {
  return civilDayNumber(settings.anchor.year, settings.anchor.month, settings.anchor.day);
}

export function dayIndexFor(
  year: number,
  month: number,
  day: number,
  settings: AlmanacSettings = DEFAULT_ALMANAC_SETTINGS,
): number {
  return civilDayNumber(year, month, day) - anchorDayNumber(settings);
}

export function gregorianAt(
  dayIndex: number,
  settings: AlmanacSettings = DEFAULT_ALMANAC_SETTINGS,
): GregorianDate {
  return civilFromDayNumber(anchorDayNumber(settings) + Math.floor(dayIndex));
}

/** 1 … 12 → 春 / 夏 / 秋 / 冬, by the Gregorian month. */
export function seasonOfMonth(month: number): Season {
  const safe = mod(Math.floor(month) - 1, 12) + 1;
  if (safe === 12 || safe <= 2) return "winter";
  if (safe <= 5) return "spring";
  if (safe <= 8) return "summer";
  return "autumn";
}

/** Days since January 1st of the same Gregorian year, 0-based. */
export function dayOfYear(dayIndex: number): number {
  const date = gregorianAt(dayIndex);
  return civilDayNumber(date.year, date.month, date.day) - civilDayNumber(date.year, 1, 1);
}

export function monthLabel(month: number): string {
  return MONTH_LABELS[Math.min(12, Math.max(1, Math.floor(month))) - 1];
}

/** 初一 … 初十, 十一 … 十九, 二十, 廿一 … 廿九, 三十. */
export function dayLabel(day: number): string {
  const safe = Math.min(30, Math.max(1, Math.floor(day)));
  if (safe === 10) return "初十";
  if (safe < 10) return `初${DAY_DIGITS[safe - 1]}`;
  if (safe === 20) return "二十";
  if (safe === 30) return "三十";
  const tens = Math.floor(safe / 10);
  return `${tens === 1 ? "十" : "廿"}${DAY_DIGITS[(safe % 10) - 1]}`;
}

export function weekdayLabel(weekday: number): string {
  return WEEKDAY_LABELS[mod(Math.floor(weekday), 7)];
}

/** The lunar date for a Gregorian day; outside LUNAR_RANGE it says so instead of guessing. */
export function lunarForDate(date: GregorianDate): LunarDate {
  return lunarFor(date);
}

interface SeasonWindow {
  start: number;
  end: number;
}

/** The civil-day numbers bounding the season a date sits in. */
function seasonWindow(date: GregorianDate, settings: AlmanacSettings = DEFAULT_ALMANAC_SETTINGS): SeasonWindow {
  const today = civilDayNumber(date.year, date.month, date.day);
  let start = Number.NEGATIVE_INFINITY;
  let end = Number.POSITIVE_INFINITY;
  for (let year = date.year - 1; year <= date.year + 1; year++) {
    for (const moment of solarTermsOfYear(year, settings)) {
      if (!SEASON_OPENING_TERMS.includes(moment.term)) continue;
      const day = civilDayNumber(moment.date.year, moment.date.month, moment.date.day);
      if (day <= today && day > start) start = day;
      if (day > today && day < end) end = day;
    }
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return { start: today - 45, end: today + 45 };
  }
  return { start, end };
}

function sameGregorian(value: unknown, date: GregorianDate): boolean {
  if (!value || typeof value !== "object") return false;
  const probe = value as Partial<GregorianDate>;
  return probe.year === date.year && probe.month === date.month && probe.day === date.day;
}

/** Calendar date for an absolute simulation minute. */
export function calendarDateAt(
  totalMinutes: number,
  settings: AlmanacSettings = DEFAULT_ALMANAC_SETTINGS,
): CityCalendarDate {
  const safe = Math.max(0, Math.floor(totalMinutes));
  const dayIndex = Math.floor(safe / MINUTES_PER_DAY);
  const almanac = almanacAt(safe, settings);
  const gregorian: GregorianDate = {
    year: almanac.date.year,
    month: almanac.date.month,
    day: almanac.date.day,
  };
  const lunar = lunarForDate(gregorian);
  const seasonSpan = seasonWindow(gregorian, settings);
  const today = civilDayNumber(gregorian.year, gregorian.month, gregorian.day);
  const date: CityCalendarDate = {
    year: gregorian.year,
    month: lunar.available ? lunar.month : gregorian.month,
    day: lunar.available ? lunar.day : gregorian.day,
    dayIndex,
    season: almanac.season,
    seasonDay: today - seasonSpan.start + 1,
    seasonLength: seasonSpan.end - seasonSpan.start,
    weekday: almanac.weekday,
    gregorian,
    lunar,
    term: almanac.term,
  };
  if (sameGregorian(almanac.termStartedOn, gregorian)) date.solarTerm = almanac.term;
  return date;
}

/** Calendar date for a 0-based day index. */
export function calendarDateFor(
  dayIndex: number,
  settings: AlmanacSettings = DEFAULT_ALMANAC_SETTINGS,
): CityCalendarDate {
  const safe = Math.max(0, Math.floor(dayIndex));
  return calendarDateAt(safe * MINUTES_PER_DAY, settings);
}

/** The term that spans the given day. */
export function solarTermOfDay(dayIndex: number): SolarTerm {
  return calendarDateFor(dayIndex).term;
}

/** True on the first of the days a term covers. */
export function solarTermBeginsOn(dayIndex: number): boolean {
  return calendarDateFor(dayIndex).solarTerm !== undefined;
}

export function formatCalendarDate(date: CityCalendarDate): string {
  return `${date.year} 年 ${formatCalendarDay(date)}`;
}

/** 正月初一 when the moon is known; 2 月 4 日 when it is not. */
export function formatCalendarDay(date: CityCalendarDate): string {
  if (date.lunar.available) return `${monthLabel(date.month)}${dayLabel(date.day)}`;
  return `${date.gregorian.month} 月 ${date.gregorian.day} 日`;
}

export function formatSeason(date: CityCalendarDate): string {
  return SEASON_LABELS[date.season];
}

function solarTermDate(term: SolarTerm, year: number, settings: AlmanacSettings = DEFAULT_ALMANAC_SETTINGS): GregorianDate | null {
  const candidates: GregorianDate[] = [];
  for (const probe of [year, year - 1, year + 1]) {
    for (const moment of solarTermsOfYear(probe, settings)) {
      if (moment.term !== term) continue;
      candidates.push({ year: moment.date.year, month: moment.date.month, day: moment.date.day });
    }
  }
  return candidates.find((date) => date.year === year) ?? candidates[0] ?? null;
}

function lunarRuleDate(
  year: number,
  month: number,
  day: number,
  lastDayOfMonth: boolean,
): GregorianDate | null {
  const attempts = lastDayOfMonth ? [30, 29, 28] : [day];
  for (const candidate of attempts) {
    const solved = gregorianForLunar(year, month, candidate, false);
    if (solved) return solved;
  }
  return null;
}

/** The Gregorian date a definition falls on in one year, or null when unresolvable. */
export function festivalDateInYear(
  definition: FestivalDefinition,
  year: number,
  settings: AlmanacSettings = DEFAULT_ALMANAC_SETTINGS,
): GregorianDate | null {
  const safeYear = Math.floor(year);
  if (!Number.isFinite(safeYear)) return null;
  if (definition.solarTerm) return solarTermDate(definition.solarTerm, safeYear, settings);
  if (definition.month && definition.day) {
    return lunarRuleDate(safeYear, definition.month, definition.day, definition.lastDayOfMonth === true);
  }
  return null;
}

/** Every display window of one observance, in chronological order. */
export function festivalWindowsFor(
  definition: FestivalDefinition,
  startDayIndex: number,
): FestivalWindow[] {
  const specs = definition.displayWindows && definition.displayWindows.length > 0
    ? definition.displayWindows
    : [{
        dayOffset: 0,
        startMinuteOfDay: definition.startMinuteOfDay,
        durationMinutes: definition.durationMinutes,
      }];
  const starts = specs
    .map((spec) => ({
      startMinute:
        (startDayIndex + Math.floor(spec.dayOffset)) * MINUTES_PER_DAY + spec.startMinuteOfDay,
      durationMinutes: Math.max(1, spec.durationMinutes),
    }))
    .sort((a, b) => a.startMinute - b.startMinute)
    .filter((window, index, all) => index === 0 || window.startMinute !== all[index - 1].startMinute);
  return starts.map((window, index) => ({
    index,
    night: index + 1,
    startMinute: window.startMinute,
    endMinute: window.startMinute + window.durationMinutes,
  }));
}

export function festivalOccurrenceFor(
  definition: FestivalDefinition,
  year: number,
  settings: AlmanacSettings = DEFAULT_ALMANAC_SETTINGS,
): FestivalOccurrence | null {
  const safeYear = Math.floor(year);
  if (!Number.isFinite(safeYear) || safeYear < 1) return null;
  const date = festivalDateInYear(definition, safeYear);
  if (!date) return null;
  const startDayIndex = dayIndexFor(date.year, date.month, date.day, settings);
  const windows = festivalWindowsFor(definition, startDayIndex);
  const startMinute = windows[0].startMinute;
  const endMinute = windows[0].endMinute;
  return {
    definition,
    year: date.year,
    month: date.month,
    day: date.day,
    startDayIndex,
    startMinute,
    endMinute,
    windows,
    displayStartMinute: windows[0].startMinute,
    displayEndMinute: windows[windows.length - 1].endMinute,
    preparationStartMinute: startMinute - definition.preparationMinutes,
  };
}

function sortOccurrences(occurrences: FestivalOccurrence[]): FestivalOccurrence[] {
  return occurrences.sort(
    (a, b) => a.startMinute - b.startMinute || a.definition.id.localeCompare(b.definition.id),
  );
}

/** Every observance opening in one Gregorian year, in start order. */
export function festivalOccurrences(
  definitions: readonly FestivalDefinition[],
  year: number,
  settings: AlmanacSettings = DEFAULT_ALMANAC_SETTINGS,
): FestivalOccurrence[] {
  const safeYear = Math.floor(year);
  if (!Number.isFinite(safeYear) || safeYear < 1) return [];
  const result: FestivalOccurrence[] = [];
  for (const definition of definitions) {
    const occurrence = festivalOccurrenceFor(definition, safeYear, settings);
    if (occurrence) result.push(occurrence);
  }
  return sortOccurrences(result);
}

/** Occurrences running at, or opening inside, the given absolute window. */
export function festivalOccurrencesBetween(
  definitions: readonly FestivalDefinition[],
  fromMinute: number,
  toMinute: number,
  settings: AlmanacSettings = DEFAULT_ALMANAC_SETTINGS,
): FestivalOccurrence[] {
  if (toMinute <= fromMinute) return [];
  const firstYear = calendarDateAt(fromMinute, settings).year - 1;
  const lastYear = calendarDateAt(toMinute, settings).year + 1;
  const result: FestivalOccurrence[] = [];
  for (let year = firstYear; year <= lastYear; year++) {
    for (const occurrence of festivalOccurrences(definitions, year, settings)) {
      if (
        occurrence.displayEndMinute < fromMinute ||
        occurrence.displayStartMinute > toMinute
      ) {
        continue;
      }
      result.push(occurrence);
    }
  }
  return sortOccurrences(result);
}

export function festivalWindowAt(
  occurrence: FestivalOccurrence,
  totalMinutes: number,
): FestivalWindow | undefined {
  return occurrence.windows.find(
    (window) => totalMinutes >= window.startMinute && totalMinutes < window.endMinute,
  );
}

/** The next window that has not opened yet, ignoring the one currently active. */
export function nextFestivalWindow(
  occurrence: FestivalOccurrence,
  totalMinutes: number,
): FestivalWindow | undefined {
  return occurrence.windows.find((window) => window.startMinute > totalMinutes);
}

export function festivalPhaseAt(
  occurrence: FestivalOccurrence,
  totalMinutes: number,
): FestivalPhase | "ended" {
  if (totalMinutes >= occurrence.displayEndMinute) return "ended";
  if (festivalWindowAt(occurrence, totalMinutes)) return "active";
  if (totalMinutes >= occurrence.preparationStartMinute) return "preparing";
  return "upcoming";
}

export function activeFestivalOccurrences(
  definitions: readonly FestivalDefinition[],
  totalMinutes: number,
  settings: AlmanacSettings = DEFAULT_ALMANAC_SETTINGS,
): FestivalOccurrence[] {
  const year = calendarDateAt(totalMinutes, settings).year;
  const result: FestivalOccurrence[] = [];
  for (let cursor = Math.max(1, year - 1); cursor <= year + 1; cursor++) {
    for (const occurrence of festivalOccurrences(definitions, cursor, settings)) {
      if (festivalWindowAt(occurrence, totalMinutes)) result.push(occurrence);
    }
  }
  return sortOccurrences(result);
}

/** The first observance that has not opened yet, searching two years ahead. */
export function nextFestivalOccurrence(
  definitions: readonly FestivalDefinition[],
  totalMinutes: number,
  settings: AlmanacSettings = DEFAULT_ALMANAC_SETTINGS,
): FestivalOccurrence | undefined {
  const year = calendarDateAt(totalMinutes, settings).year;
  let best: FestivalOccurrence | undefined;
  let bestStart = Number.POSITIVE_INFINITY;
  for (let cursor = year - 1; cursor <= year + 2; cursor++) {
    for (const occurrence of festivalOccurrences(definitions, cursor, settings)) {
      // While a window is open the observance has already begun; the next
      // one is the next night or the next festival, never this same start.
      if (festivalWindowAt(occurrence, totalMinutes)) continue;
      const nextWindow = nextFestivalWindow(occurrence, totalMinutes);
      if (!nextWindow) continue;
      if (nextWindow.startMinute < bestStart) {
        best = occurrence;
        bestStart = nextWindow.startMinute;
      }
    }
  }
  return best;
}

function toFestivalSnapshot(
  occurrence: FestivalOccurrence,
  totalMinutes: number,
): FestivalSnapshot {
  const phase = festivalPhaseAt(occurrence, totalMinutes);
  const active = festivalWindowAt(occurrence, totalMinutes);
  const next = active ?? nextFestivalWindow(occurrence, totalMinutes) ?? occurrence.windows[0];
  return {
    id: occurrence.definition.id,
    name: occurrence.definition.name,
    category: occurrence.definition.category,
    startMinute: occurrence.startMinute,
    endMinute: occurrence.endMinute,
    displayStartMinute: occurrence.displayStartMinute,
    displayEndMinute: occurrence.displayEndMinute,
    windowIndex: next.index,
    windowCount: occurrence.windows.length,
    windowStartMinute: next.startMinute,
    windowEndMinute: next.endMinute,
    phase: phase === "ended" ? "upcoming" : phase,
    minutesUntilStart: active ? 0 : Math.max(0, next.startMinute - totalMinutes),
  };
}

/** Everything the HUD and the event scheduler need to know about "today". */
export function buildCalendarSnapshot(
  totalMinutes: number,
  definitions: readonly FestivalDefinition[] = FESTIVALS,
  settings: AlmanacSettings = DEFAULT_ALMANAC_SETTINGS,
): CalendarSnapshot {
  const safe = Math.max(0, Math.floor(totalMinutes));
  const date = calendarDateAt(safe, settings);
  const next = nextFestivalOccurrence(definitions, safe, settings);
  const active = activeFestivalOccurrences(definitions, safe, settings);
  const snapshot: CalendarSnapshot = {
    date,
    dateLabel: formatCalendarDay(date),
    seasonLabel: formatSeason(date),
    termLabel: date.term,
    activeFestivals: active.map((occurrence) => toFestivalSnapshot(occurrence, safe)),
  };
  if (next) snapshot.nextFestival = toFestivalSnapshot(next, safe);
  return snapshot;
}

/** Days left in the season, 0 on its last day. */
export function daysLeftInSeason(date: CityCalendarDate): number {
  return Math.max(0, date.seasonLength - date.seasonDay);
}
