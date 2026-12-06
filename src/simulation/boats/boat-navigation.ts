import type { WorldPoint3 } from "../../world/coordinates";
import { orientedWaterwayPoints, type WaterwayGraph } from "../../world/waterway/waterway-network";
import { laneOffset, lanePoints } from "../../world/waterway/navigation-lanes";
import type { WaterwayEdge } from "../../world/waterway/waterway-types";
import { searchGraph } from "../navigation/graph-search";
import type { BoatPreset } from "../../world/boats/boat-presets";
import type { BoatRoute } from "./boat-types";

let boatRouteSequence = 0;

export function resetBoatRouteSequence(): void {
  boatRouteSequence = 0;
}

export interface BoatPathFailure {
  ok: false;
  reason: "unknown-start" | "unknown-target" | "no-path" | "unreachable" | "too-shallow";
}

export interface BoatPathSuccess {
  ok: true;
  nodeIds: string[];
  edgeIds: string[];
  points: WorldPoint3[];
  distance: number;
  laneWidth: number;
}

const MIN_UNDER_KEEL = 0.3;

function dedupe(points: WorldPoint3[], next: WorldPoint3[]): WorldPoint3[] {
  if (points.length === 0) return [...next];
  const last = points[points.length - 1]!;
  const first = next[0];
  if (!first) return points;
  const same = Math.hypot(last.x - first.x, last.y - first.y, last.z - first.z) < 1e-6;
  return same ? [...points, ...next.slice(1)] : [...points, ...next];
}

/** Route search through the channel, honouring hull width, length and draft. */
export function findBoatPath(
  graph: WaterwayGraph,
  preset: BoatPreset,
  fromNodeId: string,
  toNodeId: string,
): BoatPathSuccess | BoatPathFailure {
  const adjacency = new Map<string, { to: string; cost: number; payload: WaterwayEdge }[]>();
  let shallow = false;
  for (const [nodeId, arcs] of graph.adjacency) {
    adjacency.set(
      nodeId,
      arcs
        .filter((arc) => {
          const edge = arc.edge;
          if (edge.depth < preset.draft + MIN_UNDER_KEEL) {
            shallow = true;
            return false;
          }
          return edge.width >= preset.width + 0.8 && edge.maxVesselLength >= preset.length;
        })
        .map((arc) => ({ to: arc.to, cost: arc.cost, payload: arc.edge })),
    );
  }
  const position = (nodeId: string) => graph.nodeById.get(nodeId)?.position ?? { x: 0, y: 0, z: 0 };
  const search = searchGraph<WaterwayEdge>(
    {
      adjacency,
      heuristic: (fromId, toId) => {
        const a = position(fromId);
        const b = position(toId);
        return Math.hypot(a.x - b.x, a.z - b.z) * 0.9;
      },
    },
    fromNodeId,
    toNodeId,
  );
  if (!search.ok) {
    if (search.reason === "no-path" && shallow) return { ok: false, reason: "too-shallow" };
    return { ok: false, reason: search.reason };
  }
  const edgeIds = search.payloads.map((edge) => edge.id);
  let rawPoints: WorldPoint3[] = [];
  let distance = 0;
  let minWidth = Number.POSITIVE_INFINITY;
  for (let i = 1; i < search.nodeIds.length; i += 1) {
    const edge = graph.edgeById.get(edgeIds[i - 1]!);
    if (!edge) return { ok: false, reason: "no-path" };
    rawPoints = dedupe(rawPoints, orientedWaterwayPoints(edge, search.nodeIds[i - 1]!));
    distance += edge.length;
    minWidth = Math.min(minWidth, edge.width);
  }
  const lane = laneOffset(Number.isFinite(minWidth) ? minWidth : 6);
  return {
    ok: true,
    nodeIds: search.nodeIds,
    edgeIds,
    points: lanePoints(rawPoints, lane),
    distance: Math.round(distance * 1000) / 1000,
    laneWidth: Math.round(lane * 100) / 100,
  };
}

/**
 * A route along an explicit polyline rather than the channel graph, used by
 * festival lanes. It still ends in the water — a cruise has no berth — so the
 * caller must send the boat home afterwards.
 */
export function buildCruiseRoute(boatId: string, points: readonly WorldPoint3[], speed: number): BoatRoute {
  let distance = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]!;
    const b = points[i]!;
    distance += Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  }
  boatRouteSequence += 1;
  return {
    id: "br-" + String(boatRouteSequence).padStart(4, "0"),
    boatId,
    startNodeId: "cruise",
    targetNodeId: "cruise",
    edgeIds: [],
    nodeIds: [],
    points: points.map((point) => ({ ...point })),
    totalDistance: Math.round(distance * 1000) / 1000,
    estimatedTravelSeconds: Math.round((distance / Math.max(0.3, speed)) * 10) / 10,
  };
}

export function buildBoatRoute(input: {
  boatId: string;
  startNodeId: string;
  targetNodeId: string;
  path: BoatPathSuccess;
  speed: number;
}): BoatRoute {
  boatRouteSequence += 1;
  return {
    id: "br-" + String(boatRouteSequence).padStart(4, "0"),
    boatId: input.boatId,
    startNodeId: input.startNodeId,
    targetNodeId: input.targetNodeId,
    edgeIds: [...input.path.edgeIds],
    nodeIds: [...input.path.nodeIds],
    points: input.path.points.map((point) => ({ ...point })),
    totalDistance: input.path.distance,
    estimatedTravelSeconds: Math.round((input.path.distance / Math.max(0.3, input.speed)) * 10) / 10,
  };
}
