import type { RiverSystem } from "../types";
import type { WorldPoint2 } from "../coordinates";
import { riverCenterAtX, riverDistance, riverNormalAtX } from "../river/river-geometry";
import type { VenueLight } from "./venue-types";

/** A stretched glow on the water surface under a bank lamp. */
export interface WaterReflection {
  x: number;
  z: number;
  /** Y rotation so the strip runs from the bank into the channel. */
  rotation: number;
  width: number;
  length: number;
}

export interface WaterReflectionOptions {
  maxReflections?: number;
  /** How far beyond the waterline a lamp still counts as riverside. */
  bankReach?: number;
}

const DEFAULT_LENGTH = 7;

/**
 * Lamps standing on the bank throw a strip of light onto the water. Done as flat
 * additive planes instead of a reflection pass: the river material has no
 * reflector, and a real one would double every lantern's cost.
 */
export function planWaterReflections(
  lights: readonly VenueLight[],
  river: RiverSystem | undefined,
  options: WaterReflectionOptions = {}
): WaterReflection[] {
  if (!river) return [];
  const maxReflections = options.maxReflections ?? 32;
  const bankReach = options.bankReach ?? 7;
  const half = river.width / 2;
  const out: WaterReflection[] = [];
  for (const light of lights) {
    if (out.length >= maxReflections) break;
    const point: WorldPoint2 = { x: light.x, z: light.z };
    const distance = riverDistance(river, point);
    if (distance > half + bankReach || distance < half - 0.5) continue;
    const centre = riverCenterAtX(river, light.x);
    const normal = riverNormalAtX(river, light.x);
    const side = Math.sign(light.z - centre.z) || 1;
    // Toward the channel, starting just inside the waterline.
    const dirX = -normal.x * side;
    const dirZ = -normal.z * side;
    const reach = distance - half - 0.9 + DEFAULT_LENGTH / 2;
    out.push({
      x: light.x + dirX * reach,
      z: light.z + dirZ * reach,
      rotation: Math.atan2(dirX, dirZ),
      width: 1.15,
      length: DEFAULT_LENGTH,
    });
  }
  return out;
}
