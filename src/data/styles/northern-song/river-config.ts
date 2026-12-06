export interface RiverConfig {
  name: string;
  /** Water surface width in metres. */
  width: number;
  depth: number;
  /** Riprap bank strip on each side, from water edge outward. */
  bankWidth: number;
  /** Centre-line z at the eastern end of the town. */
  centerZ: number;
  /** Peak deviation of the meander, in metres. */
  meanderAmplitude: number;
  /** Meander wavelength as a fraction of the town width. */
  meanderWavelength: number;
  /** Number of centre-line samples across the town width. */
  samples: number;
  dockSpacing: number;
  /** Blocks whose footprint comes this close to the centre-line are dropped. */
  clearance: number;
}

export const BIANJING_RIVER: RiverConfig = {
  name: "汴河",
  width: 24,
  depth: 2.6,
  bankWidth: 6,
  centerZ: 14,
  meanderAmplitude: 5,
  meanderWavelength: 0.55,
  samples: 33,
  dockSpacing: 26,
  clearance: 22,
};

/** Game-scale berth sizes per dock type. */
export const DOCK_TYPES = {
  cargo: { width: 10, boats: 2 },
  passenger: { width: 7, boats: 1 },
  "small-pier": { width: 4, boats: 1 },
} as const;

export type DockType = keyof typeof DOCK_TYPES;
