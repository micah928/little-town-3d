import type { WorldPoint3 } from "../../world/coordinates";
import { orientedPoints, type TransportGraph } from "../../world/transport/transport-network";
import { VEHICLE_LENGTH, VEHICLE_WIDTH, type TransportEdge, type VehicleType } from "../../world/transport/transport-types";
import { searchGraph } from "../navigation/graph-search";

export interface VehiclePath {
  nodeIds: string[];
  edgeIds: string[];
  points: WorldPoint3[];
  distance: number;
  cost: number;
}

export type VehiclePathFailure = "unknown-start" | "unknown-target" | "no-path" | "unreachable";
export type VehiclePathResult = { ok: true; path: VehiclePath } | { ok: false; reason: VehiclePathFailure };

function dedupe(points: WorldPoint3[], next: WorldPoint3[]): WorldPoint3[] {
  if (points.length === 0) return [...next];
  const last = points[points.length - 1]!;
  const first = next[0];
  if (!first) return points;
  const same = Math.hypot(last.x - first.x, last.y - first.y, last.z - first.z) < 1e-6;
  return same ? [...points, ...next.slice(1)] : [...points, ...next];
}

/** A* over the vehicle network, with the found edges expanded into walk-out points. */
export function findVehiclePath(
  graph: TransportGraph,
  input: { type: VehicleType; fromNodeId: string; toNodeId: string; width?: number; length?: number },
): VehiclePathResult {
  const adjacency = graph.adjacencyFor(input.type);
  const width = input.width ?? VEHICLE_WIDTH[input.type];
  const length = input.length ?? VEHICLE_LENGTH[input.type];
  const filtered = new Map<string, { to: string; cost: number; payload: TransportEdge }[]>();
  for (const [nodeId, arcs] of adjacency) {
    filtered.set(
      nodeId,
      arcs
        .filter(
          (arc) =>
            arc.edge.allowedVehicleTypes.includes(input.type) &&
            width <= arc.edge.maxVehicleWidth + 1e-6 &&
            length <= arc.edge.maxVehicleLength + 1e-6,
        )
        .map((arc) => ({ to: arc.to, cost: arc.cost, payload: arc.edge })),
    );
  }
  const position = (nodeId: string) => graph.nodeById.get(nodeId)!.position;
  const search = searchGraph<TransportEdge>(
    {
      adjacency: filtered,
      heuristic: (fromId, toId) => {
        const a = position(fromId);
        const b = position(toId);
        return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
      },
    },
    input.fromNodeId,
    input.toNodeId,
  );
  if (!search.ok) return { ok: false, reason: search.reason };

  const edgeIds = search.payloads.map((edge) => edge.id);
  // A same-node trip has no edges; it still needs one point or the agent would
  // write an undefined position when it snaps to the end of the route.
  let points: WorldPoint3[] = edgeIds.length === 0 ? [{ ...position(input.fromNodeId) }] : [];
  let distance = 0;
  for (let i = 1; i < search.nodeIds.length; i += 1) {
    const edge = graph.edgeById.get(edgeIds[i - 1]!);
    if (!edge) return { ok: false, reason: "no-path" };
    points = dedupe(points, orientedPoints(edge, search.nodeIds[i - 1]!));
    distance += edge.length;
  }
  return {
    ok: true,
    path: {
      nodeIds: search.nodeIds,
      edgeIds,
      points,
      distance: Math.round(distance * 1000) / 1000,
      cost: Math.round(search.cost * 1000) / 1000,
    },
  };
}
