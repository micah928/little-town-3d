import { MINUTES_PER_DAY, MINUTES_PER_HOUR } from "../../../simulation/calendar/calendar-types";
import { DUSK_SUN, NIGHT_SUN } from "../day-night";

/** Bianjing (Kaifeng) sits close to 34.8° N; one latitude serves the whole town. */
export const BIANJING_LATITUDE_DEG = 34.8;
/** The moon returns to the same phase every 29.5306 days. */
export const SYNODIC_MONTH_DAYS = 29.530588853;
/** The lunar orbit tilts 5.145° off the ecliptic, so the moon leaves the sun's path. */
const LUNAR_INCLINATION_DEG = 5.145;
const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;
/** Midday disc colour; the gold only arrives at the two golden hours. */
const MIDDAY_SUN = "#fff4dc";

export interface SolarState {
  sunElevationDeg: number;
  sunAzimuthDeg: number;
  moonElevationDeg: number;
  moonAzimuthDeg: number;
  moonPhase: number;
  /** 0 … 1 fraction of the lunar disc lit at this instant. */
  moonIllumination: number;
  nightFactor: number;
  starFactor: number;
  sunColor: string;
  sunIntensity: number;
}

/**
 * Sun and moon over Bianjing for one minute of one day. Pure arithmetic: no
 * randomness, no DOM, no three. Azimuth is measured clockwise from north
 * (0 = 北, 90 = 东); elevation is degrees above the geometric horizon.
 */
export function solarState(minuteOfDay: number, dayOfYear: number, moonPhase?: number): SolarState {
  const minute = wrapMinute(minuteOfDay);
  const day = wrapDay(dayOfYear);
  const latitude = BIANJING_LATITUDE_DEG * DEG;
  const declination = solarDeclinationDeg(day) * DEG;
  /** Negative before noon, positive after: 15° per hour from the meridian. */
  const hourAngle = (minute / MINUTES_PER_HOUR - 12) * 15;

  const sunElevationDeg = elevationDeg(hourAngle, declination, latitude);
  const sunAzimuthDeg = azimuthDeg(hourAngle, declination, latitude);

  // The almanac owns the phase whenever a caller supplies it; the day-number
  // fallback keeps the dev sky lab and old call sites unchanged.
  const phase = moonPhase !== undefined && Number.isFinite(moonPhase)
    ? ((moonPhase % 1) + 1) % 1
    : moonPhaseOf(day);
  const moonIllumination = 0.5 - 0.5 * Math.cos(2 * Math.PI * phase);
  // The moon trails the sun by the phase angle, so a new moon rises with it and
  // a full moon rises as the sun sets.
  const moonHourAngle = normalizeDegrees(hourAngle - phase * 360);
  const moonDeclination =
    (declination * RAD + LUNAR_INCLINATION_DEG * Math.sin((day / 27.321582) * 2 * Math.PI)) * DEG;
  const moonElevationDeg = elevationDeg(moonHourAngle, moonDeclination, latitude);
  const moonAzimuthDeg = azimuthDeg(moonHourAngle, moonDeclination, latitude);

  // Both the sky and every artificial light read the sun's real height. The
  // old clock ramp started the lanterns at 18:30 even when the winter sun had
  // set at 17:40, leaving a black town under a night sky.
  const nightFactor = clamp01(1 - smoothstep(-7, 5, sunElevationDeg));
  // Stars wait for deeper twilight than the lanterns do.
  const starFactor = clamp01(smoothstep(4, -12, sunElevationDeg));

  const sunIntensity = clamp01(smoothstep(-3, 6, sunElevationDeg));
  const warmth = clamp01(1 - Math.abs(sunElevationDeg - 2) / 12);
  const sunColor = mixHex(
    mixHex(MIDDAY_SUN, DUSK_SUN, warmth),
    NIGHT_SUN,
    nightFactor * 0.85,
  );

  return {
    sunElevationDeg,
    sunAzimuthDeg,
    moonElevationDeg,
    moonAzimuthDeg,
    moonPhase: phase,
    moonIllumination,
    nightFactor,
    starFactor,
    sunColor,
    sunIntensity,
  };
}

/**
 * Spencer's Fourier series for solar declination: seven terms, ±0.2° over the
 * year, which is far inside the tolerance of a sky dome.
 */
function solarDeclinationDeg(day: number): number {
  const g = (2 * Math.PI * (day - 1)) / 365;
  const declination =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) +
    0.00148 * Math.sin(3 * g);
  return declination * RAD;
}

/** 0 = new moon, 0.5 = full moon; the phase advances one turn per synodic month. */
function moonPhaseOf(day: number): number {
  const elapsed = ((day - 1) % SYNODIC_MONTH_DAYS + SYNODIC_MONTH_DAYS) % SYNODIC_MONTH_DAYS;
  return elapsed / SYNODIC_MONTH_DAYS;
}

function elevationDeg(hourAngleDeg: number, declination: number, latitude: number): number {
  const sinElevation =
    Math.sin(latitude) * Math.sin(declination) +
    Math.cos(latitude) * Math.cos(declination) * Math.cos(hourAngleDeg * DEG);
  return Math.asin(clamp(sinElevation, -1, 1)) * RAD;
}

function azimuthDeg(hourAngleDeg: number, declination: number, latitude: number): number {
  const hourAngle = hourAngleDeg * DEG;
  // x points east, y points north; atan2 then reads clockwise from north.
  const east = -Math.sin(hourAngle) * Math.cos(declination);
  const north =
    Math.sin(declination) * Math.cos(latitude) -
    Math.cos(declination) * Math.sin(latitude) * Math.cos(hourAngle);
  return normalizeDegrees(Math.atan2(east, north) * RAD);
}

function normalizeDegrees(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
}

function wrapMinute(minuteOfDay: number): number {
  if (!Number.isFinite(minuteOfDay)) return 12 * MINUTES_PER_HOUR;
  return ((minuteOfDay % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
}

function wrapDay(dayOfYear: number): number {
  if (!Number.isFinite(dayOfYear)) return 172;
  return (((Math.floor(dayOfYear) - 1) % 365) + 365) % 365 + 1;
}

/** 0 when the sun is at `high`, 1 when it is at `low`; both in degrees. */
function smoothstep(low: number, high: number, value: number): number {
  const t = clamp01((value - low) / (high - low));
  return t * t * (3 - 2 * t);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function mixHex(from: string, to: string, amount: number): string {
  const t = clamp01(amount);
  const channel = (shift: number): string => {
    const a = Number.parseInt(from.slice(shift, shift + 2), 16);
    const b = Number.parseInt(to.slice(shift, shift + 2), 16);
    const mixed = Math.round(a + (b - a) * t);
    return mixed.toString(16).padStart(2, "0");
  };
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}
