/**
 * Per-surface snow bookkeeping. A single city-wide coverage scalar cannot show
 * a sunlit roof clearing while the shaded courtyard keeps its blanket, so the
 * climate keeps one small, stable record per surface class instead.
 *
 * The model is deliberately aggregate: six surface classes, no per-triangle
 * state. Every number is deterministic and JSON-safe so replay-based saves can
 * reproduce it minute for minute.
 */
import type { WeatherType } from "./weather-types";
import { WEATHER_PROFILES } from "./weather-types";

export const SURFACE_CLASSES = [
  "roof-sun",
  "roof-shade",
  "road",
  "courtyard",
  "bridge",
  "canopy",
] as const;

export type SurfaceClass = (typeof SURFACE_CLASSES)[number];

export interface SurfaceSnowState {
  coverage: number;
  depthCm: number;
  /** Minutes since the last accumulating snowfall on this surface. */
  ageMinutes: number;
  /** 0 fresh and fluffy, 1 settled and dense. */
  compaction: number;
  wetness: number;
  temperature: number;
  /** Absolute simulation minute of the last accumulation; -1 when none yet. */
  lastSnowMinute: number;
}

export type SurfaceSnowMap = Record<SurfaceClass, SurfaceSnowState>;

interface SurfaceProfile {
  /** Share of the city footprint used for the aggregate readout. */
  weight: number;
  /** How much of the sky's snow it can catch. */
  accumulation: number;
  /** Upper bound; a windy bridge never grows a deep drift. */
  maxCoverage: number;
  maxDepthCm: number;
  /** Relative speed of melt once the surface is above freezing. */
  melt: number;
  /** Direct solar gain in degrees at full noon sun. */
  solar: number;
  /** 0 exposed, 1 deep shade; also slows melt slightly. */
  shelter: number;
  /** Snow slides off pitched or wind-scoured surfaces. */
  slope: number;
  /** How readily the layer settles under its own weight. */
  compaction: number;
  /** True when the surface reads ground temperature rather than air. */
  groundBased: boolean;
}

const PROFILES: Record<SurfaceClass, SurfaceProfile> = {
  "roof-sun": {
    weight: 0.16,
    accumulation: 0.42,
    maxCoverage: 0.58,
    maxDepthCm: 4,
    melt: 1.25,
    solar: 2.6,
    shelter: 0,
    slope: 0.75,
    compaction: 0.18,
    groundBased: false,
  },
  "roof-shade": {
    weight: 0.14,
    accumulation: 0.95,
    maxCoverage: 0.96,
    maxDepthCm: 6,
    melt: 0.6,
    solar: 0.35,
    shelter: 0.8,
    slope: 0.55,
    compaction: 0.12,
    groundBased: false,
  },
  road: {
    weight: 0.26,
    accumulation: 0.7,
    maxCoverage: 0.82,
    maxDepthCm: 5.5,
    melt: 1.1,
    solar: 0.8,
    shelter: 0.1,
    slope: 0.05,
    compaction: 0.7,
    groundBased: true,
  },
  courtyard: {
    weight: 0.18,
    accumulation: 0.9,
    maxCoverage: 0.9,
    maxDepthCm: 8,
    melt: 0.68,
    solar: 0.35,
    shelter: 0.6,
    slope: 0.08,
    compaction: 0.3,
    groundBased: true,
  },
  bridge: {
    weight: 0.06,
    accumulation: 0.32,
    maxCoverage: 0.5,
    maxDepthCm: 3,
    melt: 1.35,
    solar: 0.55,
    shelter: 0,
    slope: 0.35,
    compaction: 0.22,
    groundBased: false,
  },
  canopy: {
    weight: 0.2,
    accumulation: 0.62,
    maxCoverage: 0.75,
    maxDepthCm: 4.5,
    melt: 0.95,
    solar: 0.3,
    shelter: 0.35,
    slope: 0.6,
    compaction: 0.1,
    groundBased: false,
  },
};

export const NO_SNOW_AGE_MINUTES = 1e9;

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function round(value: number, digits = 3): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function minuteOfDay(minute: number): number {
  return ((Math.floor(minute) % 1440) + 1440) % 1440;
}

/** Noon is 1, night is 0; the shape matches the sun's own elevation. */
function solarElevation(minute: number): number {
  return Math.max(0, Math.cos((2 * Math.PI * (minuteOfDay(minute) - 720)) / 1440));
}

function skyTransmission(type: WeatherType): number {
  switch (type) {
    case "clear":
      return 1;
    case "cloudy":
      return 0.58;
    case "overcast":
      return 0.32;
    case "light-rain":
    case "moderate-rain":
    case "heavy-rain":
      return 0.12;
    case "fog":
      return 0.18;
    case "snow":
      return 0.06;
  }
}

function windStrengthOf(type: WeatherType, explicit?: number): number {
  if (Number.isFinite(explicit)) return Math.max(0, explicit as number);
  return WEATHER_PROFILES[type].windMin;
}

/**
 * Surface temperature is air/ground plus direct sun, minus shelter and the
 * latent cooling of falling snow. This is intentionally cheaper than a heat
 * equation but keeps the six classes on different trajectories.
 */
function surfaceTemperature(
  profile: SurfaceProfile,
  air: number,
  ground: number,
  minute: number,
  type: WeatherType,
  intensity: number,
  wind: number,
): number {
  const base = profile.groundBased ? ground : air;
  const solar = solarElevation(minute) * skyTransmission(type) * profile.solar;
  const latent = type === "snow" ? 3.6 + intensity * 1.4 : 0;
  const windCooling = wind * 0.12 * (1 - profile.shelter * 0.5);
  return base + solar - profile.shelter * 1.1 - latent - windCooling;
}

function freshSurface(temperature: number, wetness = 0): SurfaceSnowState {
  return {
    coverage: 0,
    depthCm: 0,
    ageMinutes: NO_SNOW_AGE_MINUTES,
    compaction: 0,
    wetness,
    temperature: round(temperature, 1),
    lastSnowMinute: -1,
  };
}

export function initialSurfaceSnow(air: number, ground: number): SurfaceSnowMap {
  const map = {} as SurfaceSnowMap;
  for (const key of SURFACE_CLASSES) {
    const profile = PROFILES[key];
    const base = profile.groundBased ? ground : air;
    map[key] = freshSurface(base + (key === "roof-sun" ? 0.4 : key === "roof-shade" ? -0.8 : 0));
  }
  return map;
}

export interface SurfaceAggregate {
  snowCoverage: number;
  snowDepth: number;
  snowAgeMinutes: number;
  surfaceWetness: number;
}

export function aggregateSurfaceSnow(map: SurfaceSnowMap): SurfaceAggregate {
  let coverage = 0;
  let wetness = 0;
  let deepest = 0;
  let oldestCovered = NO_SNOW_AGE_MINUTES;
  for (const key of SURFACE_CLASSES) {
    const profile = PROFILES[key];
    const surface = map[key];
    coverage += surface.coverage * profile.weight;
    wetness += surface.wetness * profile.weight;
    deepest = Math.max(deepest, surface.depthCm);
    if (surface.coverage > 0.02) oldestCovered = Math.min(oldestCovered, surface.ageMinutes);
  }
  return {
    snowCoverage: round(clamp01(coverage)),
    snowDepth: round(deepest, 1),
    snowAgeMinutes: oldestCovered,
    surfaceWetness: round(clamp01(wetness)),
  };
}

export interface SurfaceAdvanceInput {
  type: WeatherType;
  intensity: number;
  windStrength?: number;
}

/**
 * One step for every surface. Existing aggregate-only states (older saves and
 * fixtures) are promoted to six equal entries before this runs, so a restored
 * city never loses its blanket merely because the schema grew.
 */
export function advanceSurfaceSnow(
  previous: SurfaceSnowMap,
  nextMinute: number,
  air: number,
  ground: number,
  input: SurfaceAdvanceInput,
  stepMinutes: number,
): SurfaceSnowMap {
  const step = Math.max(1, stepMinutes);
  const type = input.type;
  const intensity = clamp01(input.intensity);
  const wind = windStrengthOf(type, input.windStrength);
  const raining =
    type === "light-rain" || type === "moderate-rain" || type === "heavy-rain";
  const next = {} as SurfaceSnowMap;

  for (const key of SURFACE_CLASSES) {
    const profile = PROFILES[key];
    const surface = previous[key] ?? freshSurface(air);
    const rawTemperature = surfaceTemperature(profile, air, ground, nextMinute, type, intensity, wind);
    // A snow-covered surface cannot warm much past freezing while the layer is
    // still melting; without this cap a bright January noon would erase a
    // 96-hour blanket that the air temperature never touched.
    const temperature = surface.coverage > 0.02 ? Math.min(rawTemperature, 0.6) : rawTemperature;
    const coldEnough = type === "snow" && temperature <= 1.3 && air <= 3.5;
    let coverage = surface.coverage;
    let depthCm = surface.depthCm;
    let age = surface.ageMinutes;
    let compaction = surface.compaction;
    let lastSnow = surface.lastSnowMinute;

    if (coldEnough) {
      // Fresh snow: accumulate toward the surface's own ceiling, and let the
      // new layer reset the settled state only partially.
      const gain = (0.12 + intensity * 0.62) * (step / 60);
      const slopeLoss = 1 - profile.slope * 0.28;
      // A bare surface catches snow fast; an almost-covered one only fills in.
      // Without the burst the first hour of snowfall left roofs, branches and the
      // road clean while the flakes were already falling — the scene read as a
      // bug. The long tail (settling, compaction, melt) is untouched, so a snow
      // day still builds up over hours instead of appearing in one frame.
      const burst = 1 + 6 * (1 - coverage);
      coverage += (profile.maxCoverage - coverage) * Math.min(0.45, gain * profile.accumulation * slopeLoss * 2.2 * burst);
      depthCm += (0.4 + intensity * 1.6) * profile.accumulation * slopeLoss * (1 - depthCm / profile.maxDepthCm) * (step / 60);
      age = 0;
      lastSnow = nextMinute;
      compaction = Math.max(0, compaction - 0.012 * (step / 60));
    } else {
      age = Math.min(NO_SNOW_AGE_MINUTES, age + step);
      if (coverage > 0.005) {
        // Settling: coverage stays, depth falls; roads and courtyards compact
        // fastest because they are walked and drained.
        const settleTarget = Math.min(0.92, profile.compaction + Math.min(age, 4320) / 4320 * 0.12);
        compaction += (settleTarget - compaction) * (step / (8 * 60));
        depthCm = Math.max(0, depthCm - depthCm * compaction * 0.035 * (step / 60));
        const rainMelt = raining ? 0.045 + intensity * 0.08 : 0;
        const meltPerHour =
          (0.003 + Math.max(0, temperature) * 0.018 + rainMelt + wind * 0.0015) *
          profile.melt *
          (1 - profile.shelter * 0.18) *
          (1 - profile.slope * 0.12);
        const beforeMelt = coverage;
        coverage = Math.max(0, coverage - meltPerHour * (step / 60));
        const removedFraction = beforeMelt > 0.001 ? (beforeMelt - coverage) / beforeMelt : 0;
        // Depth follows the fraction of cover that actually melted, plus a slow
        // settling term; it must not reach zero while visible cover remains.
        depthCm = Math.max(0, depthCm * (1 - removedFraction * 0.92));
        depthCm = Math.max(0, depthCm - depthCm * compaction * 0.02 * (step / 60));
      }
    }

    if (coverage <= 0.004) {
      coverage = 0;
      depthCm = 0;
    }
    if (depthCm <= 0.01) depthCm = 0;

    const wetTarget = raining ? Math.min(1, 0.45 + intensity * 0.6) : type === "snow" ? 0.35 : type === "fog" ? 0.2 : 0;
    const wetness = surface.wetness + (wetTarget - surface.wetness) * (step / (4 * 60));
    next[key] = {
      coverage: round(clamp01(coverage)),
      depthCm: round(clamp01(depthCm / profile.maxDepthCm) * profile.maxDepthCm, 2),
      ageMinutes: Math.round(age),
      compaction: round(clamp01(compaction)),
      wetness: round(clamp01(wetness)),
      temperature: round(temperature, 1),
      lastSnowMinute: lastSnow,
    };
  }
  return next;
}

/** Promote a legacy aggregate-only state into the six-surface schema. */
export function surfacesFromAggregate(
  coverage: number,
  depthCm: number,
  ageMinutes: number,
  wetness: number,
  temperature: number,
  lastSnowMinute = -1,
): SurfaceSnowMap {
  const map = {} as SurfaceSnowMap;
  for (const key of SURFACE_CLASSES) {
    map[key] = {
      coverage: clamp01(coverage),
      depthCm: Math.max(0, depthCm),
      ageMinutes: Math.max(0, ageMinutes),
      compaction: 0,
      wetness: clamp01(wetness),
      temperature,
      lastSnowMinute,
    };
  }
  return map;
}

export function surfaceCoverage(map: SurfaceSnowMap, key: SurfaceClass): number {
  return map[key]?.coverage ?? 0;
}