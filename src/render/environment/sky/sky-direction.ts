/**
 * Bridges the almanac clock to sky geometry: a day-of-year and a world-space
 * direction for the sun or moon. Pure functions, no React and no renderer, so
 * the lighting rig, the sky dome and the tests all agree on one convention.
 */
export interface SkyCalendarDate {
  year: number;
  month: number;
  day: number;
}

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** 1-based day of the year, 1 = 1 月 1 日. The almanac publishes no such field. */
export function dayOfYear(date: SkyCalendarDate): number {
  const month = Math.min(12, Math.max(1, Math.round(date.month)));
  const day = Math.max(1, Math.round(date.day));
  let total = day;
  for (let index = 0; index < month - 1; index += 1) {
    total += index === 1 && isLeapYear(date.year) ? 29 : MONTH_DAYS[index];
  }
  return total;
}

export interface SkyVector { x: number; y: number; z: number }

/**
 * Azimuth is clockwise from north (0 = 北, 90 = 东). The scene runs with +X east
 * and -Z north, so one degree of azimuth is a rotation about +Y from -Z to +X.
 */
export function solarVector(azimuthDeg: number, elevationDeg: number, radius = 1): SkyVector {
  const azimuth = (azimuthDeg * Math.PI) / 180;
  const elevation = (elevationDeg * Math.PI) / 180;
  const horizontal = Math.cos(elevation) * radius;
  return {
    x: Math.sin(azimuth) * horizontal,
    y: Math.sin(elevation) * radius,
    z: -Math.cos(azimuth) * horizontal,
  };
}
