/**
 * Global walking pace. The correction belongs to the street, not to a resident:
 * every preset keeps its own base speed and the multiplier is applied once on
 * top of it, so retuning one resident never changes the rest of the town.
 */
export interface PedestrianMotionConfig {
  enabled: boolean;
  movementMultiplier: number;
}

export const DEFAULT_PEDESTRIAN_MOTION: PedestrianMotionConfig = {
  enabled: true,
  movementMultiplier: 0.5,
};

/** The itemised arithmetic behind one walker's speed, for the resident panel. */
export interface PedestrianSpeedBreakdown {
  baseSpeed: number;
  movementMultiplier: number;
  crowdFactor: number;
  weatherFactor: number;
  effectiveSpeed: number;
}

function positiveFactor(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 1;
}

function baseSpeedOf(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** The configured multiplier, or exactly 1 while the correction is switched off. */
export function movementMultiplierOf(config: PedestrianMotionConfig): number {
  return config.enabled ? positiveFactor(config.movementMultiplier) : 1;
}

/**
 * Metres per second while walking: base × global correction × crowd pace ×
 * weather. Allocation-free: this runs for every walker on every step.
 */
export function effectiveWalkSpeed(
  baseSpeed: number,
  config: PedestrianMotionConfig,
  crowdPaceFactor = 1,
  weatherSpeedFactor = 1,
): number {
  return (
    baseSpeedOf(baseSpeed) *
    movementMultiplierOf(config) *
    positiveFactor(crowdPaceFactor) *
    positiveFactor(weatherSpeedFactor)
  );
}

/** Same arithmetic as {@link effectiveWalkSpeed}, itemised for panels and tests. */
export function speedBreakdown(
  baseSpeed: number,
  config: PedestrianMotionConfig,
  crowdPaceFactor = 1,
  weatherSpeedFactor = 1,
): PedestrianSpeedBreakdown {
  const base = baseSpeedOf(baseSpeed);
  const movementMultiplier = movementMultiplierOf(config);
  const crowdFactor = positiveFactor(crowdPaceFactor);
  const weatherFactor = positiveFactor(weatherSpeedFactor);
  return {
    baseSpeed: base,
    movementMultiplier,
    crowdFactor,
    weatherFactor,
    effectiveSpeed: base * movementMultiplier * crowdFactor * weatherFactor,
  };
}
