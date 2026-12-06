import { BOAT_PRESETS, type BoatPreset } from "../../world/boats/boat-presets";

/** Decorative parts are authored against a 16 m hull and scaled from there. */
export const DRAGON_REFERENCE_LENGTH = 16;
export const DRAGON_BOAT_CAPACITY = 8;
export const DRAGON_SEATS_PER_SIDE = 4;

export interface DragonBoatSeed {
  boatId: string;
  type: string;
}

export interface DragonBoatPose {
  boatId: string;
  length: number;
  beam: number;
  /** Local offsets, in metres, relative to the hull origin at the waterline. */
  head: { y: number; z: number; scale: number };
  tail: { y: number; z: number; scale: number };
  stripes: { x: number; y: number; sx: number; sy: number; sz: number }[];
  seats: { x: number; y: number; z: number; side: number; scale: number }[];
  drum: { y: number; z: number; scale: number };
  drummer: { y: number; z: number; scale: number };
  flags: { x: number; y: number; z: number; scale: number; variant: number }[];
}

/**
 * Turns the day's race roster into head, tail, hull-stripe and rower offsets.
 *
 * Pure on purpose: the rendering layer only multiplies these by the boat's
 * pose matrix, so a race can be verified without a WebGL context.
 */
export function planDragonBoats(boats: readonly DragonBoatSeed[], racingIds: readonly string[]): DragonBoatPose[] {
  const racing = new Set(racingIds);
  const poses: DragonBoatPose[] = [];
  for (const boat of boats) {
    if (!racing.has(boat.boatId)) continue;
    if (poses.length >= DRAGON_BOAT_CAPACITY) break;
    const preset = PRESET_BY_TYPE.get(boat.type);
    // A boat type the fleet does not know cannot be dressed; skip it rather
    // than abort the whole race on a render-only detail.
    if (!preset) continue;
    poses.push(poseFor(boat.boatId, preset));
  }
  return poses;
}

const PRESET_BY_TYPE = new Map<string, BoatPreset>(BOAT_PRESETS.map((preset) => [preset.type, preset]));

function poseFor(boatId: string, preset: BoatPreset): DragonBoatPose {
  const length = preset.length;
  const beam = preset.width;
  const deck = preset.draft * 0.24;
  const hull = length / DRAGON_REFERENCE_LENGTH;
  const headScale = hull * 1.7;
  const bodyScale = hull * 1.6;
  return {
    boatId,
    length,
    beam,
    head: { y: deck + 0.55 * headScale, z: length * 0.46, scale: headScale },
    tail: { y: deck + 0.28 * headScale, z: -length * 0.44, scale: headScale },
    stripes: [-1, 1].map((side) => ({
      x: side * beam * 0.47,
      y: deck + 0.22,
      sx: hull * 0.08,
      sy: hull * 0.62,
      sz: length * 0.72,
    })),
    drum: { y: deck + 0.46 * bodyScale, z: length * 0.1, scale: bodyScale },
    drummer: { y: deck + 0.62 * bodyScale, z: length * 0.17, scale: bodyScale * 0.92 },
    flags: [-1, 1].map((side) => ({
      x: side * beam * 0.42,
      y: deck + 0.2,
      z: side < 0 ? -length * 0.34 : length * 0.3,
      scale: hull,
      variant: teamVariant(boatId),
    })),
    seats: Array.from({ length: DRAGON_SEATS_PER_SIDE * 2 }, (_, index) => {
      const seat = Math.floor(index / 2);
      const side = index % 2 === 0 ? -1 : 1;
      return {
        x: side * beam * 0.5,
        y: deck + 0.62 * bodyScale,
        z: length * (0.2 - seat * 0.13),
        side,
        scale: bodyScale,
      };
    }),
  };
}

/** Stable team colour per hull, so a race keeps its colours between frames. */
function teamVariant(boatId: string): number {
  let hash = 0;
  for (let index = 0; index < boatId.length; index += 1) hash = (hash * 31 + boatId.charCodeAt(index)) >>> 0;
  return hash % 4;
}
