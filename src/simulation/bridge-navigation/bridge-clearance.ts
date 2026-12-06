import { bridgeDeckHeight, ABUTMENT_INSET } from "../../world/bridges/rainbow-bridge-generator";
import type { Bridge, RiverSystem } from "../../world/types/historical";

/**
 * These two numbers mirror the deck construction in
 * src/render/bridges/bridge-geometry.ts (DECK_THICKNESS, ARCH_DROP). The
 * clearance is derived from the same arch formula the mesh uses, never typed in
 * as a measured constant.
 */
export const DECK_THICKNESS = 0.24;
export const ARCH_DROP = 0.42;
/** Freeboard kept between a lowered mast top and the deck underside. */
export const CLEARANCE_SAFETY_MARGIN = 0.35;
export const APPROACH_DISTANCE = 34;

export interface BridgeClearanceConfig {
  bridgeId: string;
  name: string;
  /** Horizontal width of the navigable opening at water level. */
  openingWidth: number;
  /** Height above the waterline under the crown. */
  openingHeight: number;
  waterLevel: number;
  approachDistance: number;
  clearanceSafetyMargin: number;
  deckCrownY: number;
  deckUndersideY: number;
}

export function bridgeClearanceConfig(bridge: Bridge, river: RiverSystem): BridgeClearanceConfig {
  const deckCrownY = bridgeDeckHeight(bridge, 0.5);
  const deckUndersideY = deckCrownY - DECK_THICKNESS - ARCH_DROP;
  const waterLevel = 0;
  const openingWidth = Math.min(Math.max(4, river.width - 2), Math.max(4, bridge.span - ABUTMENT_INSET * 2));
  return {
    bridgeId: bridge.id,
    name: bridge.name,
    openingWidth: Math.round(openingWidth * 100) / 100,
    openingHeight: Math.round((deckUndersideY - waterLevel) * 1000) / 1000,
    waterLevel,
    approachDistance: APPROACH_DISTANCE,
    clearanceSafetyMargin: CLEARANCE_SAFETY_MARGIN,
    deckCrownY: Math.round(deckCrownY * 1000) / 1000,
    deckUndersideY: Math.round(deckUndersideY * 1000) / 1000,
  };
}

/** A mast must come down when the raised height does not clear the arch. */
export function needsMastLowering(mastHeight: number, clearance: BridgeClearanceConfig): boolean {
  return mastHeight + clearance.clearanceSafetyMargin > clearance.openingHeight;
}

/** Highest point a boat may carry while passing this bridge. */
export function maxPassingHeight(clearance: BridgeClearanceConfig): number {
  return Math.max(0, clearance.openingHeight - clearance.clearanceSafetyMargin);
}
