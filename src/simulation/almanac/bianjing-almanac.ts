/**
 * The almanac snapshot the bottom board reads: everything the city knows about
 * today, assembled from the one absolute minute counter.
 */
import type { AlmanacSettings, AlmanacSnapshot, GregorianDate, SolarTermMoment } from "./almanac-types";
import { DEFAULT_ALMANAC_SETTINGS } from "./almanac-types";
import type { Season } from "../calendar/calendar-types";
import { SOLAR_TERMS } from "../calendar/calendar-types";
import {
  compareGregorian,
  dayNumber,
  ganzhiYear,
  gregorianFromMinute,
  weekdayOf,
  zodiacOf
} from "./gregorian";
import { lunarFor } from "./lunar";
import { moonStateOnDay } from "./lunar-astronomical";
import { solarTermsOfYear, termStateAt } from "./solar-terms";
import { sunTimesOf } from "./sun-times";

const TERMS_PER_SEASON = 6;

/** 0–5 春, 6–11 夏, 12–17 秋, 18–23 冬. */
export function seasonOfTermIndex(termIndex: number): Season {
  const index = ((termIndex % SOLAR_TERMS.length) + SOLAR_TERMS.length) % SOLAR_TERMS.length;
  if (index < TERMS_PER_SEASON) return "spring";
  if (index < 2 * TERMS_PER_SEASON) return "summer";
  if (index < 3 * TERMS_PER_SEASON) return "autumn";
  return "winter";
}

/** The moment the current season opened: 立春 / 立夏 / 立秋 / 立冬. */
function seasonStartMoment(
  date: GregorianDate,
  seasonStartIndex: number,
  settings: AlmanacSettings
): SolarTermMoment {
  const thisYear = solarTermsOfYear(date.year, settings);
  const lichun = thisYear[0];
  const termYear = compareGregorian(date, lichun.date) < 0 ? date.year - 1 : date.year;
  const moments = termYear === date.year ? thisYear : solarTermsOfYear(termYear, settings);
  return moments[seasonStartIndex];
}

export function almanacAt(
  totalMinutes: number,
  settings: AlmanacSettings = DEFAULT_ALMANAC_SETTINGS
): AlmanacSnapshot {
  const { date } = gregorianFromMinute(totalMinutes, settings);
  const minuteOfDay = ((totalMinutes % 1440) + 1440) % 1440;
  const moon = moonStateOnDay(dayNumber(date), minuteOfDay / 1440);
  const lunar = lunarFor(date);
  const termState = termStateAt(date, settings);
  const termIndex = SOLAR_TERMS.indexOf(termState.term);
  const seasonStartIndex = termIndex - (termIndex % TERMS_PER_SEASON);
  const seasonStart = seasonStartMoment(date, seasonStartIndex, settings);
  const year = lunar.available ? lunar.year : date.year;

  return {
    date,
    weekday: weekdayOf(date),
    ganzhiYear: ganzhiYear(year),
    zodiac: zodiacOf(year),
    lunar,
    term: termState.term,
    termStartedOn: termState.startedOn,
    daysIntoTerm: termState.daysIntoTerm,
    nextTerm: termState.next,
    sun: sunTimesOf(date),
    moon,
    season: seasonOfTermIndex(termIndex),
    seasonDay: dayNumber(date) - dayNumber(seasonStart.date) + 1
  };
}
