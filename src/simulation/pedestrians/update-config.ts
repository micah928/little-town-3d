/** How often each mobility band resolves avoidance, in simulated minutes. */
export interface SimulationUpdateConfig {
  nearUpdateInterval: number;
  midUpdateInterval: number;
  farUpdateInterval: number;
  scheduleUpdateInterval: number;
  interactionUpdateInterval: number;
}

export const DEFAULT_SIMULATION_UPDATE: SimulationUpdateConfig = {
  nearUpdateInterval: 0.2,
  midUpdateInterval: 0.5,
  farUpdateInterval: 1,
  scheduleUpdateInterval: 0.2,
  interactionUpdateInterval: 1,
};

export type MobilityBand = "near" | "mid" | "far";

export interface MobilityBandConfig {
  nearRadius: number;
  midRadius: number;
}

export const DEFAULT_MOBILITY_BANDS: MobilityBandConfig = { nearRadius: 70, midRadius: 180 };

/** Bands are measured from the camera focus, so the watched street gets the detail. */
export function bandFor(distance: number, bands: MobilityBandConfig = DEFAULT_MOBILITY_BANDS): MobilityBand {
  if (distance <= bands.nearRadius) return "near";
  if (distance <= bands.midRadius) return "mid";
  return "far";
}

export function intervalFor(band: MobilityBand, config: SimulationUpdateConfig = DEFAULT_SIMULATION_UPDATE): number {
  if (band === "near") return config.nearUpdateInterval;
  if (band === "mid") return config.midUpdateInterval;
  return config.farUpdateInterval;
}
