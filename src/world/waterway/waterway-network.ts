import type { WorldPoint3 } from "../coordinates";
import type { WaterwayEdge, WaterwayNetwork, WaterwayNode } from "./waterway-types";

export interface WaterwayArc {
  to: string;
  edge: WaterwayEdge;
  cost: number;
}

export interface WaterwayGraph {
  network: WaterwayNetwork;
  nodeById: Map<string, WaterwayNode>;
  edgeById: Map<string, WaterwayEdge>;
  adjacency: Map<string, WaterwayArc[]>;
  nearestNode: (point: { x: number; z: number }, predicate?: (node: WaterwayNode) => boolean) => WaterwayNode | null;
}

export function buildWaterwayGraph(network: WaterwayNetwork): WaterwayGraph {
  const nodeById = new Map(network.nodes.map((node) => [node.id, node]));
  const edgeById = new Map(network.edges.map((edge) => [edge.id, edge]));
  const adjacency = new Map<string, WaterwayArc[]>();
  for (const node of network.nodes) adjacency.set(node.id, []);
  for (const edge of network.edges) {
    if (!nodeById.has(edge.fromNodeId) || !nodeById.has(edge.toNodeId)) continue;
    const cost = edge.length * edge.costFactor;
    if (edge.direction !== "backward") {
      adjacency.get(edge.fromNodeId)!.push({ to: edge.toNodeId, edge, cost });
    }
    if (edge.direction !== "forward") {
      adjacency.get(edge.toNodeId)!.push({ to: edge.fromNodeId, edge, cost });
    }
  }
  const nearestNode = (
    point: { x: number; z: number },
    predicate?: (node: WaterwayNode) => boolean,
  ): WaterwayNode | null => {
    let best: WaterwayNode | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const node of network.nodes) {
      if (predicate && !predicate(node)) continue;
      const distance = Math.hypot(node.position.x - point.x, node.position.z - point.z);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = node;
      }
    }
    return best;
  };
  return { network, nodeById, edgeById, adjacency, nearestNode };
}

/** Edge points oriented from `fromNodeId` towards the far end. */
export function orientedWaterwayPoints(edge: WaterwayEdge, fromNodeId: string): WorldPoint3[] {
  if (edge.fromNodeId === fromNodeId) return edge.points;
  return [...edge.points].reverse();
}
