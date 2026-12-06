import type { TownConfig } from "../config";
import type { HistoricalLayout, StreetClass } from "../../data/styles/northern-song/street-config";
import { NORTHERN_SONG_STREETS } from "../../data/styles/northern-song/street-config";
import type { RiverSystem } from "../types";
import { riverCenterAtX, riverHalfCorridor } from "../river/river-geometry";
import { seededRandom } from "../../core/random";

export interface StreetLine {
  /** Fixed x for north–south streets, fixed z for east–west ones. */
  coordinate: number;
  streetClass: StreetClass;
  width: number;
  sidewalk: number;
  orientation: "vertical" | "horizontal";
  /** Half-width including the sidewalk: blocks are inset by this. */
  halfInset: number;
}

export interface StreetLayout {
  verticals: StreetLine[];
  horizontals: StreetLine[];
  /** Corridor z bounds used to cut roads that reach the water. */
  riverZ: { min: number; max: number };
}

const RIVER_MARGIN = 1.5;

function line(
  coordinate: number,
  streetClass: StreetClass,
  orientation: "vertical" | "horizontal"
): StreetLine {
  const rule = NORTHERN_SONG_STREETS[streetClass];
  return {
    coordinate,
    streetClass,
    width: rule.width,
    sidewalk: rule.sidewalk,
    orientation,
    halfInset: rule.width / 2 + rule.sidewalk,
  };
}

/**
 * Resolve the plan of street centre-lines. Riverside streets are placed from
 * the extreme reach of the river corridor, so they never overlap the water even
 * where the meander swings to its widest.
 */
export function buildStreetLayout(
  config: TownConfig,
  river: RiverSystem,
  layout: HistoricalLayout
): StreetLayout {
  const rng = seededRandom(`${config.seed}:northern-song:streets`);
  const half = riverHalfCorridor(river);

  let northEdge = Infinity;
  let southEdge = -Infinity;
  for (const p of river.centerline) {
    northEdge = Math.min(northEdge, p.z - half);
    southEdge = Math.max(southEdge, p.z + half);
  }

  const riversideRule = NORTHERN_SONG_STREETS["riverside"];
  const northRiversideZ =
    northEdge - riversideRule.width / 2 - riversideRule.sidewalk - layout.northRiversideOffset;
  const southRiversideZ =
    southEdge + riversideRule.width / 2 + riversideRule.sidewalk + layout.southRiversideOffset;

  const verticals = layout.verticals
    .map((v) => line(v.coordinate + (rng() - 0.5) * v.jitter, v.streetClass, "vertical"))
    .sort((a, b) => a.coordinate - b.coordinate);

  const horizontals = [
    ...layout.horizontals.map((h) => line(h.coordinate + (rng() - 0.5) * h.jitter, h.streetClass, "horizontal" as const)),
    line(northRiversideZ, "riverside", "horizontal"),
    line(southRiversideZ, "riverside", "horizontal"),
  ].sort((a, b) => a.coordinate - b.coordinate);

  return {
    verticals,
    horizontals,
    riverZ: { min: northEdge - RIVER_MARGIN, max: southEdge + RIVER_MARGIN },
  };
}

/** Does a bridge carry the road at this x? */
export function hasBridgeAt(bridges: Array<{ center: { x: number; z: number } }>, x: number): boolean {
  return bridges.some((b) => Math.abs(b.center.x - x) < 1.5);
}

export { riverCenterAtX };
