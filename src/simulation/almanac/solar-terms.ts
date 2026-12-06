/**
 * The twenty-four solar terms, from the apparent solar longitude.
 *
 * Meeus' low-accuracy solar position (mean longitude + equation of the centre +
 * the nutation/aberration term) gives the instant a term's longitude is reached;
 * Newton steps on the 0.9856 °/day mean motion converge in a few iterations.
 * Each instant is then read on the 汴京 wall clock, so the term belongs to the
 * same calendar day the almanac shows.
 */
import type { AlmanacSettings, GregorianDate, SolarTermMoment, SolarTermState } from "./almanac-types";
import { SOLAR_TERMS } from "../calendar/calendar-types";
import { compareGregorian, dayNumber, gregorianFromDayNumber, minuteForGregorian } from "./gregorian";

const DEGREES = Math.PI / 180;
const J2000_JULIAN_DAY = 2451545.0;
const TROPICAL_CENTURY_DAYS = 36525;
/** Mean solar motion along the ecliptic, degrees per day. */
const MEAN_DAILY_MOTION = 0.98564736;
/** 立春 sits at 315°; every following term advances 15°. */
const FIRST_TERM_LONGITUDE = 315;
const DEGREES_PER_TERM = 15;
/** 立春 never strays far from 4 February, which seeds the Newton search. */
const LICHUN_SEED_MONTH = 2;
const LICHUN_SEED_DAY = 4;
const DAYS_PER_TERM = 15.2184;
/** Terms are pure for a year and a wall clock; a year is solved once, not per day. */
const TERM_CACHE_LIMIT = 16;
const TERM_CACHE = new Map<string, SolarTermMoment[]>();

function normalizeDegrees(degrees: number): number {
  const wrapped = degrees % 360;
  return wrapped < 0 ? wrapped + 360 : wrapped;
}

/** Wrap a longitude difference into (-180, 180]. */
function signedDegrees(degrees: number): number {
  const wrapped = degrees % 360;
  if (wrapped > 180) return wrapped - 360;
  if (wrapped <= -180) return wrapped + 360;
  return wrapped;
}

/** Apparent geocentric longitude of the sun, degrees in [0, 360). */
function apparentSolarLongitude(julianDay: number): number {
  const centuries = (julianDay - J2000_JULIAN_DAY) / TROPICAL_CENTURY_DAYS;
  const meanLongitude = 280.46646 + 36000.76983 * centuries + 0.0003032 * centuries * centuries;
  const meanAnomaly = (357.52911 + 35999.05029 * centuries - 0.0001537 * centuries * centuries) * DEGREES;
  const equationOfCentre =
    (1.914602 - 0.004817 * centuries - 0.000014 * centuries * centuries) * Math.sin(meanAnomaly) +
    (0.019993 - 0.000101 * centuries) * Math.sin(2 * meanAnomaly) +
    0.000289 * Math.sin(3 * meanAnomaly);
  const ascendingNode = (125.04 - 1934.136 * centuries) * DEGREES;
  return normalizeDegrees(meanLongitude + equationOfCentre - 0.00569 - 0.00478 * Math.sin(ascendingNode));
}

function termJulianDay(solarTermYear: number, termIndex: number): number {
  const target = normalizeDegrees(FIRST_TERM_LONGITUDE + termIndex * DEGREES_PER_TERM);
  const seedDay = dayNumber({ year: solarTermYear, month: LICHUN_SEED_MONTH, day: LICHUN_SEED_DAY });
  let julianDay = seedDay - 0.5 + termIndex * DAYS_PER_TERM;
  for (let step = 0; step < 32; step += 1) {
    const correction = signedDegrees(target - apparentSolarLongitude(julianDay)) / MEAN_DAILY_MOTION;
    julianDay += correction;
    if (Math.abs(correction) < 1e-7) break;
  }
  return julianDay;
}

/** The 汴京 calendar day holding a Julian-day instant. */
function localDateOf(julianDay: number, utcOffsetMinutes: number): GregorianDate {
  return gregorianFromDayNumber(Math.floor(julianDay + utcOffsetMinutes / 1440 + 0.5));
}

/**
 * The twenty-four terms of one solar-term year, in order: 立春 of `year` first,
 * 大寒 last (which falls in January of `year + 1`).
 */
export function solarTermsOfYear(year: number, settings: AlmanacSettings): SolarTermMoment[] {
  const anchor = settings.anchor;
  const key = `${year}:${settings.utcOffsetMinutes}:${anchor.year}-${anchor.month}-${anchor.day}`;
  const cached = TERM_CACHE.get(key);
  if (cached) return cached;
  const moments = SOLAR_TERMS.map((term, index) => {
    const date = localDateOf(termJulianDay(year, index), settings.utcOffsetMinutes);
    return { term, date, startMinute: minuteForGregorian(date, 0, settings) };
  });
  // Bounded so a year-hopping session cannot make this table grow without end.
  if (TERM_CACHE.size >= TERM_CACHE_LIMIT) {
    const oldest = TERM_CACHE.keys().next().value;
    if (oldest !== undefined) TERM_CACHE.delete(oldest);
  }
  TERM_CACHE.set(key, moments);
  return moments;
}

/** Where the terms stand on one calendar day: the term spanning it, and the next. */
export function termStateAt(date: GregorianDate, settings: AlmanacSettings): SolarTermState {
  const moments = [
    ...solarTermsOfYear(date.year - 1, settings),
    ...solarTermsOfYear(date.year, settings),
    ...solarTermsOfYear(date.year + 1, settings)
  ];
  let spanningIndex = 0;
  for (let index = 0; index < moments.length; index += 1) {
    if (compareGregorian(moments[index].date, date) > 0) break;
    spanningIndex = index;
  }
  const spanning = moments[spanningIndex];
  return {
    term: spanning.term,
    startedOn: spanning.date,
    daysIntoTerm: dayNumber(date) - dayNumber(spanning.date),
    next: moments[spanningIndex + 1]
  };
}
