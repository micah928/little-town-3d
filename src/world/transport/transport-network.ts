import {
  VEHICLE_LENGTH,
  VEHICLE_WIDTH,
  type TransportEdge,
  type TransportNetwork,
  type TransportNode,
  type VehicleType,
} from "./transport-types";
import { vehicleFits } from "./vehicle-restrictions";

export interface TransportArc {
  to: string;
  edge: TransportEdge;
  cost: number;
}

export interface TransportGraph {
  network: TransportNetwork;
  nodeById: Map<string, TransportNode>;
  edgeById: Map<string, TransportEdge>;
  adjacencyFor: (type: VehicleType) => Map<string, TransportArc[]>;
  nearestNode: (point: { x: number; z: number }, predicate?: (node: TransportNode) => boolean) => TransportNode | null;
}

export function buildTransportGraph(network: TransportNetwork): TransportGraph {
  const nodeById = new Map(network.nodes.map((node) => [node.id, node]));
  const edgeById = new Map(network.edges.map((edge) => [edge.id, edge]));
  const cache = new Map<VehicleType, Map<string, TransportArc[]>>();

  const adjacencyFor = (type: VehicleType): Map<string, TransportArc[]> => {
    const cached = cache.get(type);
    if (cached) return cached;
    const adjacency = new Map<string, TransportArc[]>();
    for (const node of network.nodes) adjacency.set(node.id, []);
    for (const edge of network.edges) {
      if (!vehicleFits(edge, type, VEHICLE_WIDTH[type], VEHICLE_LENGTH[type])) continue;
      if (!nodeById.has(edge.fromNodeId) || !nodeById.has(edge.toNodeId)) continue;
      const cost = edge.length * edge.costFactor;
      adjacency.get(edge.fromNodeId)!.push({ to: edge.toNodeId, edge, cost });
      adjacency.get(edge.toNodeId)!.push({ to: edge.fromNodeId, edge, cost });
    }
    cache.set(type, adjacency);
    return adjacency;
  };

  const nearestNode = (
    point: { x: number; z: number },
    predicate?: (node: TransportNode) => boolean,
  ): TransportNode | null => {
    let best: TransportNode | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const node of network.nodes) {
      if ((predicate && !predicate(node)) || node.connectedEdgeIds.length === 0) continue;
      const distance = Math.hypot(node.position.x - point.x, node.position.z - point.z);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = node;
      }
    }
    return best;
  };

  return { network, nodeById, edgeById, adjacencyFor, nearestNode };
}

/** Edge points oriented so they run from `fromNodeId` to the other endpoint. */
export function orientedPoints(edge: TransportEdge, fromNodeId: string): TransportNode["position"][] {
  if (edge.fromNodeId === fromNodeId) return edge.points;
  return [...edge.points].reverse();
}

export function loadingZoneById(network: TransportNetwork, zoneId: string) {
  return network.loadingZones.find((zone) => zone.id === zoneId || zone.ownerId === zoneId) ?? null;
}
