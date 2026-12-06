import { distanceToPolygonEdge, pointInPolygon, pointToSegment } from "../../world/coordinates";
import type { Building, Bridge, GreenSpace, RiverSystem, RoadNetwork } from "../../world/types";
import { isInRiverCorridor } from "../../world/river/river-geometry";
import type { LocationIndex } from "../locations";

/**
 * Where the temporary stalls of a market may stand.
 *
 * The planner works on the real street or green it was given: stalls go into the
 * kerb strip, never into the middle of the carriageway, never into a building, a
 * bridge deck or the river. If the street is too narrow for both stalls and
 * walkers it returns no slots instead of squeezing them in, and the caller has to
 * pick another venue or shrink the market.
 */

export interface StallFootprint {
  /** Along the street. */
  width: number;
  /** Into the street, from the kerb. */
  depth: number;
}

export const DEFAULT_STALL_FOOTPRINT: StallFootprint = { width: 2.6, depth: 1.5 };
/** Walking room that must remain between the two stall lines. */
export const STALL_WALK_CLEARANCE = 3;
const KERB_STRIP = 1;
const STALL_GAP = 1;
const BUILDING_MARGIN = 0.8;
const RIVER_MARGIN = 1;
const BRIDGE_MARGIN = 2.5;
const JUNCTION_MARGIN = 5;

export type StallLayoutReason = "unknown-venue" | "venue-too-small" | "narrow-street";

export interface StallSlot {
  index: number;
  x: number;
  z: number;
  /** Three.js yaw so the stall's width runs along the street. */
  rotation: number;
}

export interface StallLayout {
  venueId: string;
  slots: StallSlot[];
  requested: number;
  reason?: StallLayoutReason;
}

export interface StallLayoutInput {
  venueId: string;
  locations: LocationIndex;
  roads: Pick<RoadNetwork, "edges">;
  greenSpaces: readonly GreenSpace[];
  buildings: readonly Building[];
  bridges?: readonly Bridge[];
  river?: RiverSystem;
  count: number;
  footprint?: StallFootprint;
}

interface FootprintBox {
  x: number;
  z: number;
  hx: number;
  hz: number;
}

export function planStallLayout(input: StallLayoutInput): StallLayout {
  const footprint = input.footprint ?? DEFAULT_STALL_FOOTPRINT;
  const requested = Math.max(0, Math.min(32, Math.round(input.count)));
  const base: StallLayout = { venueId: input.venueId, slots: [], requested };
  if (requested === 0) return base;
  if (!input.locations.byId.has(input.venueId)) return { ...base, reason: "unknown-venue" };

  const boxes = footprintBoxes(input.buildings);
  const clear = (x: number, z: number): boolean => isClear({ x, z }, boxes, input);

  const edge = input.roads.edges.find((candidate) => candidate.id === input.venueId);
  if (edge) {
    if (input.bridges?.some((bridge) => bridge.roadId === edge.id)) {
      return { ...base, reason: "unknown-venue" };
    }
    const walkingRoom = edge.width - 2 * (KERB_STRIP + footprint.depth);
    if (walkingRoom < STALL_WALK_CLEARANCE) return { ...base, reason: "narrow-street" };
    return planAlongStreet(input.venueId, edge, footprint, requested, clear);
  }

  const green = input.greenSpaces.find((candidate) => candidate.id === input.venueId);
  if (green) return planInsideGreen(input.venueId, green, footprint, requested, clear);

  return { ...base, reason: "unknown-venue" };
}

function planAlongStreet(
  venueId: string,
  edge: { points: { x: number; z: number }[]; width: number },
  footprint: StallFootprint,
  requested: number,
  clear: (x: number, z: number) => boolean,
): StallLayout {
  const segments: { ax: number; az: number; bx: number; bz: number; length: number }[] = [];
  let total = 0;
  for (let i = 1; i < edge.points.length; i += 1) {
    const a = edge.points[i - 1]!;
    const b = edge.points[i]!;
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (length < 0.01) continue;
    segments.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, length });
    total += length;
  }
  const usable = total - 2 * JUNCTION_MARGIN;
  if (segments.length === 0 || usable < footprint.width) {
    return { venueId, slots: [], requested, reason: "venue-too-small" };
  }

  const offset = edge.width / 2 - KERB_STRIP - footprint.depth / 2;
  const step = footprint.width + STALL_GAP;
  const slots: StallSlot[] = [];
  let travelled = JUNCTION_MARGIN + footprint.width / 2;
  while (travelled <= total - JUNCTION_MARGIN - footprint.width / 2 && slots.length < requested) {
    const point = pointAtDistance(segments, travelled);
    if (point) {
      // Left-hand kerb: the normal is the road direction turned a quarter turn.
      const x = point.x - (point.dz / point.length) * offset;
      const z = point.z + (point.dx / point.length) * offset;
      if (clear(x, z)) {
        slots.push({ index: slots.length, x, z, rotation: Math.atan2(-point.dz, point.dx) });
      }
    }
    travelled += step;
  }
  if (slots.length === 0) return { venueId, slots, requested, reason: "venue-too-small" };
  return { venueId, slots, requested };
}

function planInsideGreen(
  venueId: string,
  green: GreenSpace,
  footprint: StallFootprint,
  requested: number,
  clear: (x: number, z: number) => boolean,
): StallLayout {
  const xs = green.polygon.map((point) => point.x);
  const zs = green.polygon.map((point) => point.z);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);
  const inset = footprint.depth / 2 + 1;
  const step = footprint.width + STALL_GAP;
  const centre = green.center;
  const candidates: { x: number; z: number; distance: number }[] = [];
  for (let x = minX + step / 2; x <= maxX; x += step) {
    for (let z = minZ + step / 2; z <= maxZ; z += step) {
      const point = { x, z };
      if (!pointInPolygon(point, green.polygon)) continue;
      if (distanceToPolygonEdge(point, green.polygon) < inset) continue;
      if (!clear(x, z)) continue;
      candidates.push({ x, z, distance: Math.hypot(x - centre.x, z - centre.z) + (x - minX) * 1e-6 + (z - minZ) * 1e-9 });
    }
  }
  candidates.sort((a, b) => a.distance - b.distance);
  const slots = candidates.slice(0, requested).map((candidate, index) => ({
    index,
    x: candidate.x,
    z: candidate.z,
    rotation: 0,
  }));
  if (slots.length === 0) return { venueId, slots, requested, reason: "venue-too-small" };
  return { venueId, slots, requested };
}

function pointAtDistance(
  segments: { ax: number; az: number; bx: number; bz: number; length: number }[],
  distance: number,
): { x: number; z: number; dx: number; dz: number; length: number } | null {
  let remaining = distance;
  for (const segment of segments) {
    if (remaining > segment.length) {
      remaining -= segment.length;
      continue;
    }
    const t = remaining / segment.length;
    return {
      x: segment.ax + (segment.bx - segment.ax) * t,
      z: segment.az + (segment.bz - segment.az) * t,
      dx: segment.bx - segment.ax,
      dz: segment.bz - segment.az,
      length: segment.length,
    };
  }
  return null;
}

function footprintBoxes(buildings: readonly Building[]): FootprintBox[] {
  return buildings.map((building) => {
    const halfWidth = building.width / 2;
    const halfDepth = building.depth / 2;
    const cos = Math.abs(Math.cos(building.rotation));
    const sin = Math.abs(Math.sin(building.rotation));
    return {
      x: building.position.x,
      z: building.position.z,
      hx: halfWidth * cos + halfDepth * sin + BUILDING_MARGIN,
      hz: halfWidth * sin + halfDepth * cos + BUILDING_MARGIN,
    };
  });
}

function isClear(
  point: { x: number; z: number },
  boxes: readonly FootprintBox[],
  input: StallLayoutInput,
): boolean {
  for (const box of boxes) {
    if (Math.abs(point.x - box.x) <= box.hx && Math.abs(point.z - box.z) <= box.hz) return false;
  }
  if (input.river && isInRiverCorridor(input.river, point, RIVER_MARGIN)) return false;
  for (const bridge of input.bridges ?? []) {
    if (pointToSegment(point, bridge.start, bridge.end) < bridge.deckWidth / 2 + BRIDGE_MARGIN) return false;
  }
  return true;
}
