import type { Bridge, RiverSystem } from "../types";
import { riverCenterAtX } from "../river/river-geometry";
import { bridgeDeckHeight } from "./rainbow-bridge-generator";

export interface BridgeValidation {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export function validateBridges(bridges: Bridge[], river: RiverSystem): BridgeValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const waterHalf = river.width / 2;

  if (bridges.length === 0) errors.push("no bridge generated");
  if (!bridges.some((b) => b.type === "rainbow")) errors.push("bianjing needs a rainbow bridge");

  const seen = new Set<string>();
  for (const b of bridges) {
    if (seen.has(b.id)) errors.push(`duplicate bridge id ${b.id}`);
    seen.add(b.id);

    if (b.span < river.width) errors.push(`${b.id} span ${b.span.toFixed(1)} narrower than the river`);
    if (b.deckWidth <= 0) errors.push(`${b.id} deck width must be positive`);
    if ((b.piers ?? []).length > 0) errors.push(`${b.id} must not stand on piers in the water`);

    const cz = riverCenterAtX(river, b.center.x).z;
    const halfDeck = b.span / 2;
    if (b.start.z > cz - waterHalf) errors.push(`${b.id} start abutment stands in the water`);
    if (b.end.z < cz + waterHalf) errors.push(`${b.id} end abutment stands in the water`);
    if (Math.abs(b.start.z - (cz - halfDeck)) > 0.01) warnings.push(`${b.id} start abutment off the centre-line`);

    const crown = bridgeDeckHeight(b, 0.5);
    if (crown <= river.depth + 0.8) errors.push(`${b.id} crown leaves no navigation clearance`);

    // A woven arch must actually be interlaced, and the deck must climb.
    if (b.type === "rainbow") {
      if (b.beamCount < 8) errors.push(`${b.id} needs an interlaced beam count`);
      if (b.archRise < 2) errors.push(`${b.id} arch rise too shallow for a woven arch`);
      if (bridgeDeckHeight(b, 0) > 0.6 + 0.05) warnings.push(`${b.id} deck does not land on the bank`);
    }

    for (const p of [b.start, b.end, b.center]) {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) errors.push(`${b.id} has non-finite anchor`);
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}
