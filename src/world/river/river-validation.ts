import type { RiverSystem } from "../types";
import type { WorldBounds } from "../coordinates";
import { boundsContain } from "../coordinates/bounds";
import { riverHalfCorridor } from "./river-geometry";

export interface RiverValidation {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export function validateRiver(river: RiverSystem, bounds: WorldBounds): RiverValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const half = riverHalfCorridor(river);

  if (river.centerline.length < 3) errors.push("river centre-line needs at least 3 points");
  if (!(river.width > 0)) errors.push("river width must be positive");

  for (const p of river.centerline) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) {
      errors.push("river centre-line has non-finite point");
      break;
    }
    if (!boundsContain(bounds, p.x, p.z, 0)) {
      errors.push(`river centre-line point (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) outside bounds`);
      break;
    }
    if (p.z - half < bounds.minZ || p.z + half > bounds.maxZ) {
      warnings.push("river corridor reaches the town edge");
      break;
    }
  }

  // Smoothness: consecutive heading changes must stay small.
  let maxTurn = 0;
  for (let i = 1; i < river.centerline.length - 1; i++) {
    const a = river.centerline[i - 1];
    const b = river.centerline[i];
    const c = river.centerline[i + 1];
    const h1 = Math.atan2(b.z - a.z, b.x - a.x);
    const h2 = Math.atan2(c.z - b.z, c.x - b.x);
    let d = Math.abs(h2 - h1);
    if (d > Math.PI) d = Math.PI * 2 - d;
    maxTurn = Math.max(maxTurn, d);
  }
  if (maxTurn > Math.PI / 6) warnings.push(`river heading changes up to ${(maxTurn * 180 / Math.PI).toFixed(1)}° per sample`);

  return { valid: errors.length === 0, errors, warnings };
}
