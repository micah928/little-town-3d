/**
 * Continuous climate derived from the calendar rather than from a season bucket.
 * Weather still supplies cloud, rain and wind; this module owns the slowly
 * changing quantities that must not jump at a solar term: air, ground and water
 * temperature, wetness, snow cover and river ice.
 */
import { calendarDateAt } from "../calendar/calendar";
import {
  advanceSurfaceSnow,
  aggregateSurfaceSnow,
  initialSurfaceSnow,
  surfacesFromAggregate,
  type SurfaceSnowMap,
} from "./surface-snow";
import type { WeatherType } from "./weather-types";

const DAYS_PER_YEAR = 365.2422;
const PEAK_DAY_OF_YEAR = 201;
const MINUTES_PER_DAY = 1440;
export const CLIMATE_STEP_MINUTES = 10;
export const SNOW_RETENTION_MINUTES = 72 * 60;
/** Finite "no snow" sentinel: snapshots must stay JSON-safe. */
const NO_SNOW_AGE_MINUTES = 1e9;

export interface ClimateInput {
  type: WeatherType;
  intensity: number;
  /** Weather profile offset plus the seeded segment jitter, in degrees. */
  offset: number;
  /** Weather run wind in m/s; absent on older fixtures, where the profile floor is used. */
  windStrength?: number;
  windDirection?: number;
}

export interface ClimateState {
  airTemperature: number;
  groundTemperature: number;
  waterTemperature: number;
  temperatureMin: number;
  temperatureMax: number;
  snowCoverage: number;
  snowDepth: number;
  iceCoverage: number;
  /** Area-weighted shore ice; freezes before the channel. */
  iceShoreCoverage: number;
  /** Area-weighted channel ice; only advances once the shore is established. */
  iceCenterCoverage: number;
  surfaceWetness: number;
  snowAgeMinutes: number;
  /** Per-surface snow ledger: roof-sun/roof-shade/road/courtyard/bridge/canopy. */
  surfaces: SurfaceSnowMap;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export const ICE_SHORE_AREA_FRACTION = 0.34;
export const ICE_CENTER_AREA_FRACTION = 0.66;

/** Shore ice is shallow water near both banks; the channel is the remaining area. */
export function combineIceCoverage(shore: number, center: number): number {
  return clamp01(clamp01(shore) * ICE_SHORE_AREA_FRACTION + clamp01(center) * ICE_CENTER_AREA_FRACTION);
}

export function dayOfYearOf(gregorian: { year: number; month: number; day: number }): number {
  const leap = gregorian.year % 4 === 0 && (gregorian.year % 100 !== 0 || gregorian.year % 400 === 0);
  const lengths = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let day = gregorian.day;
  for (let month = 0; month < gregorian.month - 1; month++) day += lengths[month];
  return day;
}

/** Smooth annual curve: ~3°C in deep winter, ~27°C in late July. */
export function seasonalTemperatureAt(dayOfYear: number): number {
  return 15 + 12 * Math.cos((2 * Math.PI * (dayOfYear - PEAK_DAY_OF_YEAR)) / DAYS_PER_YEAR);
}

/** Peak at 14:00, trough around 02:00; ±5°C at the default latitude. */
export function diurnalOffsetAt(minuteOfDay: number): number {
  return 5 * Math.cos((2 * Math.PI * (minuteOfDay - 14 * 60)) / MINUTES_PER_DAY);
}

export function airTemperatureAt(minute: number, input: ClimateInput): number {
  const date = calendarDateAt(Math.max(0, Math.floor(minute)));
  const doy = dayOfYearOf(date.gregorian);
  const minuteOfDay = ((Math.floor(minute) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const value = seasonalTemperatureAt(doy) + diurnalOffsetAt(minuteOfDay) + input.offset;
  return Math.round(value * 10) / 10;
}

export function initialClimate(minute: number, input: ClimateInput): ClimateState {
  const air = airTemperatureAt(minute, input);
  const dayStart = Math.floor(minute / MINUTES_PER_DAY) * MINUTES_PER_DAY;
  const date = calendarDateAt(dayStart);
  const doy = dayOfYearOf(date.gregorian);
  const ground = Math.round((air - 0.8) * 10) / 10;
  return {
    airTemperature: air,
    groundTemperature: ground,
    waterTemperature: Math.round((seasonalTemperatureAt(doy) - 3.5) * 10) / 10,
    temperatureMin: airTemperatureAt(dayStart + 5 * 60, input),
    temperatureMax: airTemperatureAt(dayStart + 14 * 60, input),
    snowCoverage: 0,
    snowDepth: 0,
    iceCoverage: 0,
    iceShoreCoverage: 0,
    iceCenterCoverage: 0,
    surfaceWetness: 0,
    snowAgeMinutes: NO_SNOW_AGE_MINUTES,
    surfaces: initialSurfaceSnow(air, ground),
  };
}

export function advanceClimate(
  previous: ClimateState,
  minute: number,
  input: ClimateInput,
  stepMinutes = CLIMATE_STEP_MINUTES,
): ClimateState {
  const step = Math.max(1, stepMinutes);
  const nextMinute = minute + step;
  const air = airTemperatureAt(nextMinute, input);
  const ground = previous.groundTemperature + (air - previous.groundTemperature) * (step / (3 * 60));
  const water = previous.waterTemperature + (air - 3.5 - previous.waterTemperature) * (step / (12 * 60));
  // Older aggregate-only states (pre-V1.2.4 fixtures and replayed saves) are
  // promoted before the per-surface step, never silently dropped.
  const hasSurfaceSnow = previous.surfaces
    ? Object.values(previous.surfaces).some((surface) => surface.coverage > 0.01)
    : false;
  const previousSurfaces = previous.surfaces && (hasSurfaceSnow || previous.snowCoverage <= 0.01)
    ? previous.surfaces
    : surfacesFromAggregate(
        previous.snowCoverage,
        previous.snowDepth,
        previous.snowAgeMinutes,
        previous.surfaceWetness,
        air,
      );
  const surfaces = advanceSurfaceSnow(
    previousSurfaces,
    nextMinute,
    air,
    Math.round(ground * 10) / 10,
    input,
    step,
  );
  const aggregate = aggregateSurfaceSnow(surfaces);

  // Shore ice and channel ice are separate ledgers: the banks and shallows
  // freeze first, and the channel only closes after the shore cover is robust.
  let iceShoreCoverage = previous.iceShoreCoverage ?? previous.iceCoverage;
  let iceCenterCoverage = previous.iceCenterCoverage ?? previous.iceCoverage;
  iceShoreCoverage = clamp01(iceShoreCoverage);
  iceCenterCoverage = clamp01(iceCenterCoverage);
  if (water < 1.8) {
    const shoreCold = clamp01((1.8 - water) / 3.2);
    iceShoreCoverage += (1 - iceShoreCoverage) * shoreCold * (step / 420);
  }
  if (water < 0.8) {
    const centerCold = clamp01((0.8 - water) / 2.2);
    const shoreGate = clamp01((iceShoreCoverage - 0.35) / 0.45);
    iceCenterCoverage += (1 - iceCenterCoverage) * centerCold * shoreGate * (step / 600);
  }
  if (water > 1.6) {
    iceCenterCoverage -= (step / 420) * (0.5 + (water - 1.6) * 0.1);
    iceShoreCoverage -= (step / 900) * (0.25 + (water - 1.6) * 0.05);
  }
  iceShoreCoverage = clamp01(iceShoreCoverage);
  iceCenterCoverage = clamp01(iceCenterCoverage);
  const iceCoverage = combineIceCoverage(iceShoreCoverage, iceCenterCoverage);

  const dayStart = Math.floor(nextMinute / MINUTES_PER_DAY) * MINUTES_PER_DAY;
  return {
    airTemperature: air,
    groundTemperature: Math.round(ground * 10) / 10,
    waterTemperature: Math.round(water * 10) / 10,
    temperatureMin: airTemperatureAt(dayStart + 5 * 60, input),
    temperatureMax: airTemperatureAt(dayStart + 14 * 60, input),
    snowCoverage: aggregate.snowCoverage,
    snowDepth: aggregate.snowDepth,
    iceCoverage: Math.round(iceCoverage * 1000) / 1000,
    iceShoreCoverage: Math.round(iceShoreCoverage * 1000) / 1000,
    iceCenterCoverage: Math.round(iceCenterCoverage * 1000) / 1000,
    surfaceWetness: aggregate.surfaceWetness,
    snowAgeMinutes: aggregate.snowAgeMinutes,
    surfaces,
  };
}