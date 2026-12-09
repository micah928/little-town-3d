import type { WorldPoint3 } from "../../world/coordinates";
import { lanePoints, orientedWaterwayPoints } from "../../world/waterway";
import type { WaterwayEdge, WaterwayNetwork } from "../../world/waterway/waterway-types";

/**
 * A stretch of river that a festival may close for a race.
 *
 * The zone is carved out of the real waterway network: a chain of channel edges
 * that are wide and deep enough for the boats, carry no bridge, and do not run
 * through a dock spur. Spectator docks are reported so the crowd has somewhere
 * real to stand. Nothing here moves a boat; see BoatSystem.cruise.
 */

/** Venue id the dragon-boat event reserves; the zone itself is simulated state. */
export const WATER_EVENT_VENUE_ID = "water:race-course";

export interface WaterEventRouteOptions {
  /** Metres of racing water the festival needs. */
  minLength?: number;
  /** Boats that must fit side by side. */
  lanes?: number;
  boatWidth?: number;
  boatLength?: number;
  minDepth?: number;
  /** Water kept between hulls and between the outermost hull and the bank. */
  margin?: number;
}

export interface WaterEventZone {
  startNodeId: string;
  endNodeId: string;
  nodeIds: string[];
  edgeIds: string[];
  /** Channel centreline, oriented start → end. */
  points: WorldPoint3[];
  length: number;
  minWidth: number;
  minDepth: number;
  lanes: number;
  /** Docks within reach of the zone, usable by spectators. */
  spectatorDockIds: string[];
}

export interface WaterEventLane {
  index: number;
  /** Signed metres from the centreline; positive is to the right of travel. */
  offset: number;
  points: WorldPoint3[];
}

const DEFAULTS: Required<WaterEventRouteOptions> = {
  // Three bridges split the river into 112 m / 68 m reaches at most (the
  // longest bridge-free one is 西便桥→虹桥 at 112.0 m), so a 120 m floor would
  // silently cancel the 端午 race. 100 m keeps a margin over the real 112 m.
  minLength: 100,
  lanes: 3,
  boatWidth: 1.9,
  boatLength: 6,
  minDepth: 0.6,
  margin: 0.8,
};

function withDefaults(options: WaterEventRouteOptions): Required<WaterEventRouteOptions> {
  return {
    minLength: Math.max(10, options.minLength ?? DEFAULTS.minLength),
    lanes: Math.max(1, Math.round(options.lanes ?? DEFAULTS.lanes)),
    boatWidth: Math.max(0.5, options.boatWidth ?? DEFAULTS.boatWidth),
    boatLength: Math.max(1, options.boatLength ?? DEFAULTS.boatLength),
    minDepth: Math.max(0.1, options.minDepth ?? DEFAULTS.minDepth),
    margin: Math.max(0, options.margin ?? DEFAULTS.margin),
  };
}

function requiredWidth(options: Required<WaterEventRouteOptions>): number {
  return options.lanes * options.boatWidth + (options.lanes + 1) * options.margin;
}

function usable(edge: WaterwayEdge, dockNodes: ReadonlySet<string>, options: Required<WaterEventRouteOptions>): boolean {
  if (edge.bridgeId !== undefined) return false;
  if (dockNodes.has(edge.fromNodeId) || dockNodes.has(edge.toNodeId)) return false;
  if (edge.width < requiredWidth(options)) return false;
  if (edge.depth < options.minDepth) return false;
  if (edge.maxVesselLength < options.boatLength) return false;
  return true;
}

function appendPoints(points: WorldPoint3[], next: readonly WorldPoint3[]): void {
  const last = points[points.length - 1];
  const first = next[0];
  if (!first) return;
  const same = last !== undefined && Math.hypot(last.x - first.x, last.y - first.y, last.z - first.z) < 1e-6;
  const addition = same ? next.slice(1) : next;
  for (const point of addition) points.push({ ...point });
}

interface Chain {
  nodeIds: string[];
  edgeIds: string[];
  points: WorldPoint3[];
  length: number;
  minWidth: number;
  minDepth: number;
}

/**
 * Walks a linear chain of eligible edges from a chain end.
 *
 * `firstEdgeId` lets a bridge abutment start a chain: an abutment sits mid-river
 * with two channel edges, so it is never a degree-1 end, yet the stretch between
 * two bridges is exactly the water a race can use.
 */
function walkChain(
  startNodeId: string,
  adjacency: Map<string, { to: string; edge: WaterwayEdge }[]>,
  firstEdgeId?: string,
  stopAt: ReadonlySet<string> = new Set(),
): Chain {
  const nodeIds = [startNodeId];
  const edgeIds: string[] = [];
  const points: WorldPoint3[] = [];
  let length = 0;
  let minWidth = Number.POSITIVE_INFINITY;
  let minDepth = Number.POSITIVE_INFINITY;
  let current = startNodeId;
  let previousEdgeId: string | null = null;
  if (firstEdgeId) {
    const seed = (adjacency.get(current) ?? []).find((arc) => arc.edge.id === firstEdgeId);
    if (!seed) return { nodeIds, edgeIds, points, length: 0, minWidth: 0, minDepth: 0 };
    edgeIds.push(seed.edge.id);
    appendPoints(points, orientedWaterwayPoints(seed.edge, current));
    length += seed.edge.length;
    minWidth = seed.edge.width;
    minDepth = seed.edge.depth;
    previousEdgeId = seed.edge.id;
    current = seed.to;
    nodeIds.push(current);
  }
  for (let guard = 0; guard < 256; guard += 1) {
    const arcs = (adjacency.get(current) ?? []).filter((arc) => arc.edge.id !== previousEdgeId);
    if (arcs.length !== 1) break;
    const arc = arcs[0]!;
    if (edgeIds.includes(arc.edge.id)) break;
    edgeIds.push(arc.edge.id);
    appendPoints(points, orientedWaterwayPoints(arc.edge, current));
    length += arc.edge.length;
    minWidth = Math.min(minWidth, arc.edge.width);
    minDepth = Math.min(minDepth, arc.edge.depth);
    previousEdgeId = arc.edge.id;
    current = arc.to;
    nodeIds.push(current);
    if (stopAt.has(current)) break;
  }
  return {
    nodeIds,
    edgeIds,
    points,
    length: Math.round(length * 10) / 10,
    minWidth: Number.isFinite(minWidth) ? minWidth : 0,
    minDepth: Number.isFinite(minDepth) ? minDepth : 0,
  };
}

function spectatorDocks(network: WaterwayNetwork, points: readonly WorldPoint3[], radius = 45): string[] {
  const docks = new Set<string>();
  for (const slot of network.slots) {
    for (const point of points) {
      if (Math.hypot(slot.position.x - point.x, slot.position.z - point.z) <= radius) {
        docks.add(slot.dockId);
        break;
      }
    }
  }
  return [...docks].sort((a, b) => a.localeCompare(b));
}

/**
 * The longest legal race stretch, or null when the river cannot hold one.
 * Deterministic: ties break on node id, never on map iteration order.
 */
export function planWaterEventZone(
  network: WaterwayNetwork,
  options: WaterEventRouteOptions = {},
): WaterEventZone | null {
  const settings = withDefaults(options);
  const dockNodes = new Set(
    network.nodes.filter((node) => node.type === "dock").map((node) => node.id),
  );
  const adjacency = new Map<string, { to: string; edge: WaterwayEdge }[]>();
  for (const node of network.nodes) adjacency.set(node.id, []);
  for (const edge of network.edges) {
    if (!usable(edge, dockNodes, settings)) continue;
    adjacency.get(edge.fromNodeId)?.push({ to: edge.toNodeId, edge });
    adjacency.get(edge.toNodeId)?.push({ to: edge.fromNodeId, edge });
  }
  // The channel node under each bridge is where a race stretch legally ends, so
  // it has to be able to start one as well — otherwise the water between two
  // bridges is never walked and the course has to jump an arch.
  const nodeType = new Map(network.nodes.map((node) => [node.id, node.type] as const));
  const abutments = new Set<string>();
  for (const edge of network.edges) {
    if (!edge.bridgeId) continue;
    for (const id of [edge.fromNodeId, edge.toNodeId]) {
      if (nodeType.get(id) === "channel") abutments.add(id);
    }
  }
  const ends = network.nodes
    .filter((node) => (adjacency.get(node.id) ?? []).length === 1)
    .map((node) => node.id)
    .sort((a, b) => a.localeCompare(b));
  const candidates: { start: string; firstEdgeId?: string }[] = ends.map((start) => ({ start }));
  for (const abutment of [...abutments].sort((a, b) => a.localeCompare(b))) {
    for (const arc of adjacency.get(abutment) ?? []) {
      candidates.push({ start: abutment, firstEdgeId: arc.edge.id });
    }
  }
  let best: Chain | null = null;
  for (const { start, firstEdgeId } of candidates) {
    const chain = walkChain(start, adjacency, firstEdgeId, abutments);
    if (chain.length < settings.minLength) continue;
    if (!best || chain.length > best.length || (chain.length === best.length && chain.nodeIds[0]! < best.nodeIds[0]!)) {
      best = chain;
    }
  }
  if (!best) return null;
  return {
    startNodeId: best.nodeIds[0]!,
    endNodeId: best.nodeIds[best.nodeIds.length - 1]!,
    nodeIds: best.nodeIds,
    edgeIds: best.edgeIds,
    points: best.points,
    length: best.length,
    minWidth: best.minWidth,
    minDepth: best.minDepth,
    lanes: settings.lanes,
    spectatorDockIds: spectatorDocks(network, best.points),
  };
}

/** Side-by-side lanes across the zone, outermost hull still inside the banks. */
export function waterEventLanes(zone: WaterEventZone, count = zone.lanes): WaterEventLane[] {
  const safe = Math.max(1, Math.min(4, Math.round(count)));
  const spacing = Math.min(4.4, Math.max(1.2, (zone.minWidth - 2.4) / safe));
  const lanes: WaterEventLane[] = [];
  for (let index = 0; index < safe; index += 1) {
    const offset = Math.round((index - (safe - 1) / 2) * spacing * 100) / 100;
    lanes.push({ index, offset, points: lanePoints(zone.points, offset) });
  }
  return lanes;
}
