import type { CityEventCategory } from "../../simulation/events/event-types";

/**
 * Festival dressing, planned as plain numbers.
 *
 * The renderer owns geometry and materials; this file only answers "where do the
 * lanterns, banner poles and stages stand". Inputs are the live event windows and
 * the stalls those events already placed, so decorations can never float over a
 * street where nothing is happening and disappear the moment the event closes.
 */

export interface DecorationEventInput {
  id: string;
  definitionId: string;
  category: CityEventCategory;
  status: string;
  venueId: string;
  tags?: readonly string[];
}

export interface DecorationStallInput {
  id: string;
  eventId: string;
  x: number;
  z: number;
  rotation: number;
  isOpen: boolean;
}

export interface DecorationAnchor {
  x: number;
  z: number;
  rotation: number;
}

/** A shopfront window that turns warm while the street is dressed. */
export interface DecorationBuildingInput {
  x: number;
  z: number;
  rotation: number;
  width: number;
  depth: number;
}

export interface DecorationStage {
  x: number;
  z: number;
  rotation: number;
  width: number;
  depth: number;
}

/** A rope strung between two poles; the lanterns hang under it. */
export interface DecorationSpan {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}

export interface DecorationPlan {
  /** Paper lanterns hung over the stalls (y is chosen by the renderer). */
  lanterns: DecorationAnchor[];
  /** Timber poles that carry the lantern row. */
  posts: DecorationAnchor[];
  /** Cloth banners at the mouth of the ground. */
  banners: DecorationAnchor[];
  /** Raised boards for performances. */
  stages: DecorationStage[];
  /** Ropes between the lantern poles. */
  strings: DecorationSpan[];
  /** Warm shop windows on the buildings that front the dressed street. */
  windowLights: DecorationAnchor[];
}

export const LANTERN_LIMIT = 96;
export const POST_LIMIT = 24;
export const BANNER_LIMIT = 12;
export const STAGE_LIMIT = 4;
export const STRING_LIMIT = 12;
export const WINDOW_LIGHT_LIMIT = 64;

const LIVE_STATUSES = new Set(["active", "peak", "winding-down"]);
const LANTERN_CATEGORIES = new Set<CityEventCategory>(["festival", "market", "religious"]);
const LANTERN_TAGS = new Set(["lantern", "market", "stalls", "night"]);
const STAGE_CATEGORIES = new Set<CityEventCategory>(["public", "festival"]);
const STAGE_TAGS = new Set(["performance", "stage", "theatre"]);

const EMPTY: DecorationPlan = {
  lanterns: [],
  posts: [],
  banners: [],
  stages: [],
  strings: [],
  windowLights: [],
};

function wantsLanterns(event: DecorationEventInput): boolean {
  if (LANTERN_CATEGORIES.has(event.category)) return true;
  return (event.tags ?? []).some((tag) => LANTERN_TAGS.has(tag));
}

function wantsStage(event: DecorationEventInput): boolean {
  if (event.definitionId === "street-performance") return true;
  if (!STAGE_CATEGORIES.has(event.category)) return false;
  return (event.tags ?? []).some((tag) => STAGE_TAGS.has(tag));
}

/** Midpoint and heading of a stall row, used for the banner at its mouth. */
function rowMiddle(stalls: readonly DecorationStallInput[]): DecorationAnchor | null {
  if (stalls.length === 0) return null;
  const first = stalls[0];
  const last = stalls[stalls.length - 1];
  return {
    x: (first.x + last.x) / 2,
    z: (first.z + last.z) / 2,
    rotation: first.rotation,
  };
}

/**
 * Deterministic: stalls are sorted by id, events by id, and nothing is random.
 * The same minute always dresses the same street the same way.
 */
/**
 * The window of one building that looks onto a point.
 *
 * Buildings are rotated boxes, so the answer is decided in the building's own
 * frame: whichever wall the street lies beyond gets the warm pane, and the pane
 * is pushed a hand's width clear of the plaster.
 */
function windowToward(building: DecorationBuildingInput, target: { x: number; z: number }): DecorationAnchor {
  const dx = target.x - building.x;
  const dz = target.z - building.z;
  const cos = Math.cos(building.rotation);
  const sin = Math.sin(building.rotation);
  // rotateY maps local +x to (cos, -sin) and local +z to (sin, cos).
  const along = dx * cos - dz * sin;
  const across = dx * sin + dz * cos;
  const halfWidth = building.width / 2;
  const halfDepth = building.depth / 2;
  let normalX: number;
  let normalZ: number;
  let reach: number;
  if (Math.abs(across) * halfWidth >= Math.abs(along) * halfDepth) {
    const side = across >= 0 ? 1 : -1;
    normalX = sin * side;
    normalZ = cos * side;
    reach = halfDepth + 0.06;
  } else {
    const side = along >= 0 ? 1 : -1;
    normalX = cos * side;
    normalZ = -sin * side;
    reach = halfWidth + 0.06;
  }
  return {
    x: building.x + normalX * reach,
    z: building.z + normalZ * reach,
    rotation: Math.atan2(normalX, normalZ),
  };
}

export function planEventDecorations(input: {
  events: readonly DecorationEventInput[];
  stalls: readonly DecorationStallInput[];
  buildings?: readonly DecorationBuildingInput[];
  venueCentre?: (venueId: string) => { x: number; z: number } | null;
}): DecorationPlan {
  const live = input.events
    .filter((event) => LIVE_STATUSES.has(event.status))
    .slice()
    .sort((a, b) => a.id.localeCompare(b.id));
  if (live.length === 0) return EMPTY;

  const plan: DecorationPlan = {
    lanterns: [],
    posts: [],
    banners: [],
    stages: [],
    strings: [],
    windowLights: [],
  };
  const stallsByEvent = new Map<string, DecorationStallInput[]>();
  for (const stall of input.stalls) {
    const bucket = stallsByEvent.get(stall.eventId);
    if (bucket) bucket.push(stall);
    else stallsByEvent.set(stall.eventId, [stall]);
  }
  for (const bucket of stallsByEvent.values()) bucket.sort((a, b) => a.id.localeCompare(b.id));

  for (const event of live) {
    const stalls = stallsByEvent.get(event.id) ?? [];
    if (wantsLanterns(event) && stalls.length > 0 && plan.lanterns.length < LANTERN_LIMIT) {
      for (const stall of stalls) {
        if (plan.lanterns.length >= LANTERN_LIMIT) break;
        plan.lanterns.push({ x: stall.x, z: stall.z, rotation: stall.rotation });
      }
      if (plan.posts.length < POST_LIMIT) {
        const first = stalls[0];
        const last = stalls[stalls.length - 1];
        plan.posts.push({ x: first.x, z: first.z, rotation: first.rotation });
        if (stalls.length > 1 && plan.posts.length < POST_LIMIT) {
          plan.posts.push({ x: last.x, z: last.z, rotation: last.rotation });
          if (plan.strings.length < STRING_LIMIT) {
            plan.strings.push({ x1: first.x, z1: first.z, x2: last.x, z2: last.z });
          }
        }
      }
      const middle = rowMiddle(stalls);
      if (middle && input.buildings) {
        for (const building of input.buildings) {
          if (plan.windowLights.length >= WINDOW_LIGHT_LIMIT) break;
          if (Math.hypot(building.x - middle.x, building.z - middle.z) > 46) continue;
          plan.windowLights.push(windowToward(building, middle));
        }
      }
      if (middle && plan.banners.length < BANNER_LIMIT) {
        // Two metres to the side, so the banner stands beside the row, not on it.
        plan.banners.push({
          x: middle.x + Math.sin(middle.rotation) * 2.2,
          z: middle.z - Math.cos(middle.rotation) * 2.2,
          rotation: middle.rotation,
        });
      }
    }

    if (wantsStage(event) && plan.stages.length < STAGE_LIMIT) {
      const centre = input.venueCentre?.(event.venueId) ?? null;
      if (centre) {
        plan.stages.push({ x: centre.x, z: centre.z, rotation: 0, width: 6, depth: 3.6 });
        if (plan.banners.length < BANNER_LIMIT) {
          plan.banners.push({ x: centre.x + 2.6, z: centre.z, rotation: Math.PI / 2 });
        }
      }
    }
  }

  return plan;
}
