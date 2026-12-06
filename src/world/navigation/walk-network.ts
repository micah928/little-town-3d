import type { WorldPoint2, WorldPoint3 } from "../coordinates";
import type { WalkEdge, WalkNetwork, WalkNode } from "./navigation-types";

export interface WalkGraphArc {
  edgeId: string;
  toNodeId: string;
  length: number;
  cost: number;
}

export interface WalkGraph {
  network: WalkNetwork;
  nodeById: Map<string, WalkNode>;
  edgeById: Map<string, WalkEdge>;
  adjacency: Map<string, WalkGraphArc[]>;
}

export function buildWalkGraph(network: WalkNetwork): WalkGraph {
  const nodeById = new Map(network.nodes.map((node) => [node.id, node] as const));
  const edgeById = new Map(network.edges.map((edge) => [edge.id, edge] as const));
  const adjacency = new Map<string, WalkGraphArc[]>();
  for (const node of network.nodes) adjacency.set(node.id, []);
  for (const edge of network.edges) {
    if (!edge.accessible) continue;
    const cost = edge.length * edge.costFactor;
    adjacency.get(edge.fromNodeId)?.push({ edgeId: edge.id, toNodeId: edge.toNodeId, length: edge.length, cost });
    adjacency.get(edge.toNodeId)?.push({ edgeId: edge.id, toNodeId: edge.fromNodeId, length: edge.length, cost });
  }
  return { network, nodeById, edgeById, adjacency };
}

export function walkEdgesOf(graph: WalkGraph, nodeId: string): WalkGraphArc[] {
  return graph.adjacency.get(nodeId) ?? [];
}

export function nodePosition(graph: WalkGraph, nodeId: string): WorldPoint3 | null {
  return graph.nodeById.get(nodeId)?.position ?? null;
}

/** Straight-line distance between two nodes, the admissible A* heuristic. */
export function nodeHeuristic(graph: WalkGraph, fromNodeId: string, toNodeId: string): number {
  const a = graph.nodeById.get(fromNodeId);
  const b = graph.nodeById.get(toNodeId);
  if (!a || !b) return 0;
  return Math.hypot(b.position.x - a.position.x, b.position.y - a.position.y, b.position.z - a.position.z);
}

export function nearestWalkNode(graph: WalkGraph, point: WorldPoint2, filter?: (node: WalkNode) => boolean): WalkNode | null {
  let best: WalkNode | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const node of graph.network.nodes) {
    if (filter && !filter(node)) continue;
    const distance = Math.hypot(node.position.x - point.x, node.position.z - point.z);
    if (distance < bestDistance) {
      best = node;
      bestDistance = distance;
    }
  }
  return best;
}

/** Resample an edge into evenly spaced points, used by movement and rendering. */
export function sampleEdgePoints(edge: WalkEdge, spacing = 1): WorldPoint3[] {
  const points: WorldPoint3[] = [];
  for (let i = 1; i < edge.points.length; i++) {
    const a = edge.points[i - 1];
    const b = edge.points[i];
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / spacing));
    for (let step = 0; step < steps; step++) {
      const t = step / steps;
      points.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
    }
  }
  points.push(edge.points[edge.points.length - 1]);
  return points;
}
