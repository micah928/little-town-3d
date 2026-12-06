import type { Season } from "../calendar/calendar-types";
import type { SurfaceSnowMap } from "./surface-snow";

/**
 * Weather is a stage direction, not a climate model: eight states, each with a
 * duration band, a temperature offset and a set of likely successors. The
 * timeline in `weather-timeline.ts` is seeded, so the same city always gets the
 * same weather on the same day.
 */
export type WeatherType =
  | "clear"
  | "cloudy"
  | "overcast"
  | "light-rain"
  | "moderate-rain"
  | "heavy-rain"
  | "fog"
  | "snow";

export const WEATHER_TYPES: readonly WeatherType[] = [
  "clear",
  "cloudy",
  "overcast",
  "light-rain",
  "moderate-rain",
  "heavy-rain",
  "fog",
  "snow",
];

export const WEATHER_LABELS: Record<WeatherType, string> = {
  clear: "晴",
  cloudy: "多云",
  overcast: "阴",
  "light-rain": "小雨",
  "moderate-rain": "中雨",
  "heavy-rain": "大雨",
  fog: "雾",
  snow: "雪",
};

export interface WeatherProfile {
  /** Inclusive duration band in simulated minutes. */
  minMinutes: number;
  maxMinutes: number;
  /** Degrees added to the seasonal base temperature. */
  temperatureOffset: number;
  windMin: number;
  windMax: number;
  /** 0–1, how hard the state reads graphically (no rain for clear). */
  intensity: number;
}

export const WEATHER_PROFILES: Record<WeatherType, WeatherProfile> = {
  clear: { minMinutes: 180, maxMinutes: 420, temperatureOffset: 2, windMin: 0.4, windMax: 2.2, intensity: 0 },
  cloudy: { minMinutes: 150, maxMinutes: 360, temperatureOffset: 0.5, windMin: 0.8, windMax: 3, intensity: 0.3 },
  overcast: { minMinutes: 180, maxMinutes: 480, temperatureOffset: 0, windMin: 1, windMax: 3.6, intensity: 0.5 },
  "light-rain": { minMinutes: 90, maxMinutes: 240, temperatureOffset: -1, windMin: 1.2, windMax: 4, intensity: 0.35 },
  "moderate-rain": { minMinutes: 60, maxMinutes: 180, temperatureOffset: -2, windMin: 1.6, windMax: 5, intensity: 0.65 },
  "heavy-rain": { minMinutes: 30, maxMinutes: 90, temperatureOffset: -4, windMin: 2.4, windMax: 6.5, intensity: 0.95 },
  fog: { minMinutes: 120, maxMinutes: 300, temperatureOffset: -2.5, windMin: 0, windMax: 1.2, intensity: 0.8 },
  // Snow is the winter counterpart of moderate rain: colder, windier, and its
  // flakes read as an even wash rather than streaks.
  snow: { minMinutes: 90, maxMinutes: 300, temperatureOffset: -3, windMin: 0.9, windMax: 3.4, intensity: 0.7 },
};

/** Seasonal base temperature in degrees; the profile offset is applied on top. */
export const SEASON_TEMPERATURE: Record<Season, number> = {
  spring: 14,
  summer: 27,
  autumn: 16,
  winter: 4,
};

/**
 * Relative likelihood of each state in a season. The weights are used twice:
 * to pick the first state of a run and to bias every successor, so a winter
 * afternoon drifts towards fog instead of the summer's thunderstorms.
 */
export const SEASON_WEATHER_WEIGHTS: Record<Season, Record<WeatherType, number>> = {
  // Snow is a winter-only state: the other three seasons give it zero weight, so
  // neither the first segment nor a successor can ever pick it there.
  spring: { clear: 1.1, cloudy: 1, overcast: 0.9, "light-rain": 1, "moderate-rain": 0.7, "heavy-rain": 0.4, fog: 0.8, snow: 0 },
  summer: { clear: 1.3, cloudy: 0.8, overcast: 0.7, "light-rain": 0.9, "moderate-rain": 1.2, "heavy-rain": 1, fog: 0.4, snow: 0 },
  autumn: { clear: 1.2, cloudy: 0.9, overcast: 0.9, "light-rain": 0.9, "moderate-rain": 0.6, "heavy-rain": 0.3, fog: 1, snow: 0 },
  winter: { clear: 0.9, cloudy: 1, overcast: 1.2, "light-rain": 0.7, "moderate-rain": 0.4, "heavy-rain": 0.2, fog: 1.7, snow: 1.6 },
};

/** Base successor weights; multiplied by the season weight of the candidate. */
export const WEATHER_TRANSITIONS: Record<WeatherType, Partial<Record<WeatherType, number>>> = {
  clear: { cloudy: 4, "light-rain": 2, fog: 1, overcast: 1 },
  cloudy: { clear: 3, overcast: 3, "light-rain": 2, fog: 1, snow: 0.8 },
  overcast: { cloudy: 3, "light-rain": 3, "moderate-rain": 1, fog: 2, snow: 1.5 },
  "light-rain": { overcast: 3, "moderate-rain": 2, cloudy: 2, snow: 1.2 },
  "moderate-rain": { "light-rain": 3, "heavy-rain": 1.2, overcast: 2 },
  "heavy-rain": { "moderate-rain": 3, "light-rain": 1 },
  fog: { clear: 2, cloudy: 2, overcast: 1, snow: 0.8 },
  // Snow always has a way back out: overcast, cloud and fog all keep winter
  // weight, so a winter run can enter and leave snow repeatedly.
  snow: { overcast: 3, cloudy: 2, fog: 1.5, "light-rain": 0.8 },
};

export interface WeatherState {
  type: WeatherType;
  /** 0–1 within the type's own band. */
  intensity: number;
  /** Air temperature at the query minute (continuous annual + diurnal curve). */
  temperature: number;
  temperatureMin?: number;
  temperatureMax?: number;
  groundTemperature?: number;
  waterTemperature?: number;
  snowCoverage?: number;
  snowDepth?: number;
  iceCoverage?: number;
  /** Shore ice coverage from the V1.2.5 two-ledger model; optional for old saves. */
  iceShoreCoverage?: number;
  /** Channel ice coverage from the V1.2.5 two-ledger model; optional for old saves. */
  iceCenterCoverage?: number;
  surfaceWetness?: number;
  /** Per-surface ledger from the continuous climate; optional for old snapshots. */
  surfaces?: SurfaceSnowMap;
  windStrength: number;
  /** Bearing the wind blows toward in the XZ plane, radians; absent on old saves. */
  windDirection?: number;
  /** Absolute simulation minutes. */
  startedAt: number;
  /** Absolute minute the state gives way; omitted when the state is forced. */
  expectedEndAt?: number;
}

export interface WeatherSnapshot extends WeatherState {
  label: string;
  season: Season;
  /** Minutes left in this state; omitted when forced. */
  remainingMinutes?: number;
}