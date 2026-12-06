import type { RiverSystem } from "../types";
import type { TownConfig } from "../config";
import type { RiverConfig } from "../../data/styles/northern-song/river-config";

/**
 * Trace the meandering centre-line of the Bian river across the whole town.
 * The curve is a single sine over the town width, so it stays smooth and
 * deterministic while never looking like a folded polyline.
 */
export function generateRiver(config: TownConfig, riverConfig: RiverConfig): RiverSystem {
  const minX = -config.width / 2;
  const maxX = config.width / 2;
  const samples = Math.max(9, riverConfig.samples);
  const centerline: { x: number; z: number }[] = [];

  for (let i = 0; i < samples; i++) {
    const t = i / (samples - 1);
    const x = minX + t * (maxX - minX);
    const phase = t * Math.PI * 2 * riverConfig.meanderWavelength;
    const z = riverConfig.centerZ + Math.sin(phase) * riverConfig.meanderAmplitude;
    centerline.push({ x: Math.round(x * 1000) / 1000, z: Math.round(z * 1000) / 1000 });
  }

  return {
    id: "river-bian",
    name: riverConfig.name,
    centerline,
    width: riverConfig.width,
    depth: riverConfig.depth,
    bankWidth: riverConfig.bankWidth,
    navigationEnabled: true,
    docks: [],
    bridges: [],
  };
}
