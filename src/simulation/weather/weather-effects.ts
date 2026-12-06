import type { ActivityType } from "../schedules/activity-types";
import type { LocationIndex } from "../locations";
import type { WeatherState, WeatherType } from "./weather-types";

/**
 * What a weather state does to the people and the shops. The numbers are
 * simulation parameters, not measurements: they are tuned so a drizzle lowers
 * the crowd on the riverside walk without emptying the town.
 */
export interface WeatherEffects {
  /** 0–1 multiplier on choosing an open-air destination. */
  outdoorAppeal: number;
  /** Multiplier on walking speed: rain slows people down. */
  walkSpeedFactor: number;
  /** 1–1.3 multiplier on the appeal of indoor venues. */
  shelterAppeal: number;
  /** Multiplier on the walk-distance weight when picking a shop. */
  walkDistanceWeight: number;
  /** Multiplier on how far the eye reaches; the renderer scales fog with it. */
  visibility: number;
}

export const WEATHER_EFFECTS: Record<WeatherType, WeatherEffects> = {
  clear: { outdoorAppeal: 1, walkSpeedFactor: 1, shelterAppeal: 1, walkDistanceWeight: 1, visibility: 1 },
  cloudy: { outdoorAppeal: 0.95, walkSpeedFactor: 1, shelterAppeal: 1.02, walkDistanceWeight: 1.02, visibility: 0.95 },
  overcast: { outdoorAppeal: 0.85, walkSpeedFactor: 0.98, shelterAppeal: 1.06, walkDistanceWeight: 1.05, visibility: 0.8 },
  "light-rain": { outdoorAppeal: 0.55, walkSpeedFactor: 0.95, shelterAppeal: 1.12, walkDistanceWeight: 1.12, visibility: 0.6 },
  "moderate-rain": { outdoorAppeal: 0.3, walkSpeedFactor: 0.9, shelterAppeal: 1.2, walkDistanceWeight: 1.2, visibility: 0.45 },
  "heavy-rain": { outdoorAppeal: 0.08, walkSpeedFactor: 0.82, shelterAppeal: 1.28, walkDistanceWeight: 1.3, visibility: 0.3 },
  fog: { outdoorAppeal: 0.7, walkSpeedFactor: 0.92, shelterAppeal: 1.1, walkDistanceWeight: 1.05, visibility: 0.25 },
  // One notch more conservative than moderate rain on every axis: snow keeps
  // people in, slows them further and closes the view sooner.
  snow: { outdoorAppeal: 0.22, walkSpeedFactor: 0.88, shelterAppeal: 1.24, walkDistanceWeight: 1.24, visibility: 0.4 },
};

/** Below this, an open-air leisure trip is not worth leaving the house for. */
export const OUTDOOR_APPEAL_THRESHOLD = 0.5;

/** Only leisure waits out the rain; work, shopping and errands still happen. */
export const WEATHER_SENSITIVE_ACTIVITIES: ReadonlySet<ActivityType> = new Set<ActivityType>([
  "resting",
  "socializing",
  "entertainment",
  "family_time",
]);

export function weatherEffects(state: WeatherState | null | undefined): WeatherEffects {
  if (!state) return WEATHER_EFFECTS.clear;
  return WEATHER_EFFECTS[state.type];
}

export function isOpenAirLocation(
  locations: Pick<LocationIndex, "parks" | "marketRoads" | "riversideRoads">,
  locationId: string,
): boolean {
  return (
    locations.parks.includes(locationId) ||
    locations.marketRoads.includes(locationId) ||
    locations.riversideRoads.includes(locationId)
  );
}

/** True when the weather is bad enough to postpone this particular outing. */
export function waitsOutWeather(
  state: WeatherState | null | undefined,
  activity: ActivityType,
  locationId: string,
  locations: Pick<LocationIndex, "parks" | "marketRoads" | "riversideRoads">,
): boolean {
  if (!state) return false;
  if (!WEATHER_SENSITIVE_ACTIVITIES.has(activity)) return false;
  if (!isOpenAirLocation(locations, locationId)) return false;
  return weatherEffects(state).outdoorAppeal < OUTDOOR_APPEAL_THRESHOLD;
}
