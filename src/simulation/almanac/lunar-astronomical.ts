/**
 * The lunisolar calendar computed from the sky, for the centuries the verified
 * 1900–2100 table cannot reach — the almanac's 1101 default anchor among them.
 *
 * Two pieces of astronomy do all the work. Meeus' mean-new-moon series
 * (Astronomical Algorithms, ch. 49) gives every 朔, and the same apparent solar
 * longitude that drives `solar-terms.ts` gives the 中气. A lunar month opens on
 * the 汴京 calendar day holding its 朔; the month holding 冬至 is the eleventh;
 * when thirteen months fit between two 冬至 the first month without a 中气 is the
 * leap month (the rule the Song calendar used from 621 onwards). Nothing here
 * reads the table, so a disagreement with it is a real day-level disagreement.
 *
 * Both instant series are evaluated as if TT were civil time, exactly as
 * `solar-terms.ts` does, so the sun and the moon share one clock. ΔT is at most
 * ~18 minutes in 1101 and under 2 minutes from 1800 on, far inside the one-day
 * tolerance a lunar date needs.
 */
import type { GregorianDate, MoonState } from "./almanac-types";
import { BIANJING_UTC_OFFSET_MINUTES } from "./almanac-types";
import { dayNumber, gregorianFromDayNumber } from "./gregorian";

const DEGREES = Math.PI / 180;
const J2000_JULIAN_DAY = 2451545.0;
const TROPICAL_CENTURY_DAYS = 36525;
/** Mean solar motion along the ecliptic, degrees per day. */
const MEAN_DAILY_MOTION = 0.98564736;
/** Mean length of a lunisolar month, days. */
const SYNODIC_MONTH = 29.530588861;
/** Meeus 49.1: the new moon of 2000 January 6. */
const NEW_MOON_EPOCH_JD = 2451550.09766;
/** Mean spacing of the 中气, days. */
const MEAN_DAYS_PER_ZHONGQI = 30.4368;
/** 冬至 sits at 270° and the 中气 follow it every 30°. */
const WINTER_SOLSTICE_LONGITUDE = 270;
const DEGREES_PER_ZHONGQI = 30;
const ZHONGQI_PER_YEAR = 12;
/** Months between two successive 冬至 when a leap month is inserted. */
const MONTHS_IN_LEAP_SUI = 13;
const LOCAL_OFFSET_DAYS = BIANJING_UTC_OFFSET_MINUTES / 1440;
const SOLSTICE_SEED_MONTH = 12;
const SOLSTICE_SEED_DAY = 21;
const NEWTON_STEPS = 24;
const NEWTON_TOLERANCE = 1e-7;

/** One lunar month, as a span of consecutive days. */
export interface AstronomicalLunarMonth {
  year: number;
  month: number;
  isLeapMonth: boolean;
  /** Julian day number of the day the month opens on. */
  startDay: number;
  /** 29 or 30. */
  days: number;
}

/** A lunar date as the sky gives it, before the shared labels are attached. */
export interface AstronomicalLunarDate {
  year: number;
  month: number;
  day: number;
  isLeapMonth: boolean;
}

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

/** Julian day (TT) at which the sun first reaches `targetDegrees` after the seed. */
function solarLongitudeJulianDay(seedJulianDay: number, targetDegrees: number): number {
  const target = normalizeDegrees(targetDegrees);
  let julianDay = seedJulianDay;
  for (let step = 0; step < NEWTON_STEPS; step += 1) {
    const correction = signedDegrees(target - apparentSolarLongitude(julianDay)) / MEAN_DAILY_MOTION;
    julianDay += correction;
    if (Math.abs(correction) < NEWTON_TOLERANCE) break;
  }
  return julianDay;
}

/** The 汴京 day number holding a Julian-day instant. */
function localDayOf(julianDay: number): number {
  return Math.floor(julianDay + LOCAL_OFFSET_DAYS + 0.5);
}

/** Julian day (TT) of the k-th new moon, k = 0 being 2000 January 6. */
function newMoonJulianDay(k: number): number {
  const t = k / 1236.85;
  const t2 = t * t;
  const t3 = t2 * t;
  const t4 = t3 * t;
  const e = 1 - 0.002516 * t - 0.0000074 * t2;
  const m = (2.5534 + 29.1053567 * k - 0.0000014 * t2 - 0.00000011 * t3) * DEGREES;
  const mp = (201.5643 + 385.81693528 * k + 0.0107582 * t2 + 0.00001238 * t3 - 0.000000058 * t4) * DEGREES;
  const f = (160.7108 + 390.67050284 * k - 0.0016118 * t2 - 0.00000227 * t3 + 0.000000011 * t4) * DEGREES;
  const omega = (124.7746 - 1.56375588 * k + 0.0020672 * t2 + 0.00000215 * t3) * DEGREES;
  const corrections =
    -0.4072 * Math.sin(mp) +
    0.17241 * e * Math.sin(m) +
    0.01608 * Math.sin(2 * mp) +
    0.01039 * Math.sin(2 * f) +
    0.00739 * e * Math.sin(mp - m) -
    0.00514 * e * Math.sin(mp + m) +
    0.00208 * e * e * Math.sin(2 * m) -
    0.00111 * Math.sin(mp - 2 * f) -
    0.00057 * Math.sin(mp + 2 * f) +
    0.00056 * e * Math.sin(2 * mp + m) -
    0.00042 * Math.sin(3 * mp) +
    0.00042 * e * Math.sin(m + 2 * f) +
    0.00038 * e * Math.sin(m - 2 * f) -
    0.00024 * e * Math.sin(2 * mp - m) -
    0.00017 * Math.sin(omega) -
    0.00007 * Math.sin(mp + 2 * m) +
    0.00004 * Math.sin(2 * mp - 2 * f) +
    0.00004 * Math.sin(3 * m) +
    0.00003 * Math.sin(mp + m - 2 * f) +
    0.00003 * Math.sin(2 * mp + 2 * f) -
    0.00003 * Math.sin(mp + m + 2 * f) +
    0.00003 * Math.sin(mp - m + 2 * f) -
    0.00002 * Math.sin(mp - m - 2 * f) -
    0.00002 * Math.sin(3 * mp + m) +
    0.00002 * Math.sin(4 * mp);
  return NEW_MOON_EPOCH_JD + SYNODIC_MONTH * k + 0.00015437 * t2 - 0.00000015 * t3 + 0.00000000073 * t4 + corrections;
}

/** The 汴京 day number the k-th new moon falls on. */
export function newMoonDay(k: number): number {
  return localDayOf(newMoonJulianDay(k));
}

/** Moon phase at one 汴京 day plus a fraction of that day (0 = local midnight). */
export function moonStateOnDay(day: number, fractionOfDay = 0): MoonState {
  const index = newMoonIndexOnOrBefore(day);
  const start = newMoonJulianDay(index);
  const next = newMoonJulianDay(index + 1);
  const instant = day - LOCAL_OFFSET_DAYS - 0.5 + fractionOfDay;
  const raw = (instant - start) / (next - start);
  const phase = ((raw % 1) + 1) % 1;
  return {
    phase,
    illumination: 0.5 - 0.5 * Math.cos(2 * Math.PI * phase),
    waxing: phase < 0.5,
  };
}

/** Index of the last new moon on or before `day`. */
function newMoonIndexOnOrBefore(day: number): number {
  let k = Math.floor((day - 0.5 - NEW_MOON_EPOCH_JD) / SYNODIC_MONTH);
  while (newMoonDay(k) > day) k -= 1;
  while (newMoonDay(k + 1) <= day) k += 1;
  return k;
}

/** Julian day (TT) of the 冬至 that closes the Gregorian year `year`. */
function winterSolsticeJulianDay(year: number): number {
  const seed = dayNumber({ year, month: SOLSTICE_SEED_MONTH, day: SOLSTICE_SEED_DAY }) - 0.5;
  return solarLongitudeJulianDay(seed, WINTER_SOLSTICE_LONGITUDE);
}

/** The 汴京 day number holding the 冬至 of a Gregorian year. */
export function winterSolsticeDay(year: number): number {
  return localDayOf(winterSolsticeJulianDay(year));
}

/** The twelve 中气 day numbers of one 冬至-to-冬至 year, 冬至 first. */
function zhongqiDays(winterSolsticeJulianDayValue: number): number[] {
  const days: number[] = [];
  let instant = winterSolsticeJulianDayValue;
  for (let index = 0; index < ZHONGQI_PER_YEAR; index += 1) {
    const target = WINTER_SOLSTICE_LONGITUDE + index * DEGREES_PER_ZHONGQI;
    if (index > 0) instant = solarLongitudeJulianDay(instant + MEAN_DAYS_PER_ZHONGQI, target);
    days.push(localDayOf(instant));
  }
  return days;
}

const SUI_CACHE = new Map<number, AstronomicalLunarMonth[]>();

/**
 * The months of the year that opens at the 冬至 of `solsticeYear`: it starts
 * with the eleventh month, runs through the tenth, and carries one leap month
 * in the years where thirteen 朔 fit between two 冬至.
 */
function suiMonths(solsticeYear: number): AstronomicalLunarMonth[] {
  const cached = SUI_CACHE.get(solsticeYear);
  if (cached) return cached;
  const solstice = winterSolsticeJulianDay(solsticeYear);
  const firstIndex = newMoonIndexOnOrBefore(localDayOf(solstice));
  const lastIndex = newMoonIndexOnOrBefore(winterSolsticeDay(solsticeYear + 1));
  const monthCount = lastIndex - firstIndex;
  const starts: number[] = [];
  for (let index = 0; index < monthCount; index += 1) starts.push(newMoonDay(firstIndex + index));
  const zhongqi = zhongqiDays(solstice);
  let leapIndex = -1;
  if (monthCount === MONTHS_IN_LEAP_SUI) {
    for (let index = 1; index < monthCount && leapIndex < 0; index += 1) {
      const start = starts[index];
      const end = starts[index + 1] - 1;
      if (!zhongqi.some((day) => day >= start && day <= end)) leapIndex = index;
    }
  }
  const months: AstronomicalLunarMonth[] = [];
  let number = 11;
  let lunarYear = solsticeYear;
  for (let index = 0; index < monthCount; index += 1) {
    const isLeapMonth = index === leapIndex;
    if (index > 0 && !isLeapMonth) number = number === 12 ? 1 : number + 1;
    if (number === 1 && !isLeapMonth) lunarYear = solsticeYear + 1;
    const startDay = starts[index];
    const nextStartDay = index + 1 < monthCount ? starts[index + 1] : newMoonDay(lastIndex);
    months.push({ year: lunarYear, month: number, isLeapMonth, startDay, days: nextStartDay - startDay });
  }
  SUI_CACHE.set(solsticeYear, months);
  return months;
}

/** Every month of one lunar year, 正月 first. 12 or 13 months of 29 or 30 days. */
export function lunarMonthsOfYear(lunarYear: number): AstronomicalLunarMonth[] {
  const head = suiMonths(lunarYear - 1).filter((month) => month.year === lunarYear);
  const tail = suiMonths(lunarYear).filter((month) => month.year === lunarYear);
  return [...head, ...tail];
}

/** The lunar date of a 汴京 calendar day, or null when the sky says nothing. */
export function astronomicalLunarFor(date: GregorianDate): AstronomicalLunarDate | null {
  const day = dayNumber(date);
  // Two 冬至-years overlap the calendar year, and the days between the last 朔
  // of one and its 冬至 belong to the next: ask both, never one.
  for (const solsticeYear of [date.year - 1, date.year]) {
    for (const month of suiMonths(solsticeYear)) {
      if (day >= month.startDay && day < month.startDay + month.days) {
        return { year: month.year, month: month.month, day: day - month.startDay + 1, isLeapMonth: month.isLeapMonth };
      }
    }
  }
  return null;
}

/** The Gregorian day a lunar date falls on, or null when that month cannot exist. */
export function astronomicalGregorianForLunar(
  year: number,
  month: number,
  day: number,
  isLeapMonth: boolean
): GregorianDate | null {
  if (month < 1 || month > 12 || day < 1 || !Number.isInteger(day)) return null;
  const months = lunarMonthsOfYear(year);
  for (const entry of months) {
    if (entry.month !== month || entry.isLeapMonth !== isLeapMonth) continue;
    if (day > entry.days) return null;
    return gregorianFromDayNumber(entry.startDay + day - 1);
  }
  return null;
}
