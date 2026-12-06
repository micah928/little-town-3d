/**
 * Sunrise and sunset for 汴京, from the NOAA solar geometry.
 *
 * The declination and the equation of time come from NOAA's fractional-year
 * series; the hour angle follows from the simplified sunrise equation
 * cos(H) = -tan(lat)·tan(decl). Clock minutes are local wall time, so the
 * equation of time and the difference between the zone meridian and 114.307°E
 * both land in the result.
 */
import type { GregorianDate, SunTimes } from "./almanac-types";
import {
  BIANJING_LATITUDE,
  BIANJING_LONGITUDE,
  BIANJING_UTC_OFFSET_MINUTES
} from "./almanac-types";
import { dayNumber } from "./gregorian";

const DEGREES = Math.PI / 180;
const MINUTES_PER_DAY = 24 * 60;
/** 12:00 as minutes after local midnight. */
const SOLAR_NOON_MINUTES = 720;
const MINUTES_PER_DEGREE = 4;

function dayOfYear(date: GregorianDate): number {
  return dayNumber(date) - dayNumber({ year: date.year, month: 1, day: 1 }) + 1;
}

interface SolarGeometry {
  /** Radians; positive north of the celestial equator. */
  declination: number;
  /** Minutes the sundial runs ahead of mean solar time. */
  equationOfTime: number;
}

function solarGeometry(day: number): SolarGeometry {
  const gamma = ((2 * Math.PI) / 365) * (day - 1 + 0.5);
  const equationOfTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));
  const declination =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);
  return { declination, equationOfTime };
}

export function sunTimesOf(date: GregorianDate): SunTimes {
  const { declination, equationOfTime } = solarGeometry(dayOfYear(date));
  const latitude = BIANJING_LATITUDE * DEGREES;
  const cosineHourAngle = -Math.tan(latitude) * Math.tan(declination);
  const solarNoon =
    SOLAR_NOON_MINUTES +
    (BIANJING_UTC_OFFSET_MINUTES - MINUTES_PER_DEGREE * BIANJING_LONGITUDE) -
    equationOfTime;

  if (cosineHourAngle >= 1) {
    const noon = Math.round(solarNoon);
    return { sunrise: noon, sunset: noon, daylightMinutes: 0 };
  }
  if (cosineHourAngle <= -1) {
    return { sunrise: 0, sunset: MINUTES_PER_DAY, daylightMinutes: MINUTES_PER_DAY };
  }

  const hourAngle = Math.acos(cosineHourAngle) / DEGREES;
  const sunrise = Math.round(solarNoon - MINUTES_PER_DEGREE * hourAngle);
  const sunset = Math.round(solarNoon + MINUTES_PER_DEGREE * hourAngle);
  return { sunrise, sunset, daylightMinutes: sunset - sunrise };
}
