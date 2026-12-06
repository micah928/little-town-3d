import type { WorldPoint3 } from "../../world/coordinates";
import { nodeHeuristic, type WalkGraph } from "../../world/navigation/walk-network";
import {
  DEFAULT_COST_PROFILE,
  type PathCostProfile,
  type PathFailure,
  type PathResult,
} from "./pathfinding-types";

export interface AstarOptions {
  profile?: PathCostProfile;
  /** Hard guard so a malformed graph cannot hang a frame. */
  maxVisited?: number;
}

interface HeapEntry {
  nodeId: string;
  f: number;
}

class MinHeap {
  private readonly items: HeapEntry[] = [];

  get size(): number {
    return this.items.length;
  }

  push(entry: HeapEntry): void {
    this.items.push(entry);
    let index = this.items.length - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (this.items[parent].f <= this.items[index].f) break;
      [this.items[parent], this.items[index]] = [this.items[index], this.items[parent]];
      index = parent;
    }
  }

  pop(): HeapEntry | undefined {
    const top = this.items[0];
    const last = this.items.pop();
    if (!top || !last || this.items.length === 0) return top;
    this.items[0] = last;
    let index = 0;
    for (;;) {
      const left = index * 2 + 1;
      const right = left + 1;
      let smallest = index;
      if (left < this.items.length && this.items[left].f < this.items[smallest].f) smallest = left;
      if (right < this.items.length && this.items[right].f < this.items[smallest].f) smallest = right;
      if (smallest === index) break;
      [this.items[smallest], this.items[index]] = [this.items[index], this.items[smallest]];
      index = smallest;
    }
    return top;
  }
}

/**
 * A* over the walk graph. The heuristic is the straight-line distance, which can
 * never exceed the real cost because every edge costs at least its own length.
 */
export function astar(graph: WalkGraph, startNodeId: string, endNodeId: string, options: AstarOptions = {}): PathResult {
  const profile = options.profile ?? DEFAULT_COST_PROFILE;
  const maxVisited = options.maxVisited ?? 20000;
  if (!graph.nodeById.has(startNodeId)) return failure("unknown-start", startNodeId, endNodeId, 0);
  if (!graph.nodeById.has(endNodeId)) return failure("unknown-target", startNodeId, endNodeId, 0);
  if (startNodeId === endNodeId) {
    const node = graph.nodeById.get(startNodeId)!;
    return {
      ok: true,
      nodeIds: [startNodeId],
      edgeIds: [],
      points: [{ ...node.position }],
      totalDistance: 0,
      cost: 0,
    };
  }

  const gScore = new Map<string, number>([[startNodeId, 0]]);
  const cameFrom = new Map<string, { nodeId: string; edgeId: string }>();
  const closed = new Set<string>();
  const open = new MinHeap();
  open.push({ nodeId: startNodeId, f: nodeHeuristic(graph, startNodeId, endNodeId) });
  let visited = 0;

  while (open.size > 0) {
    const current = open.pop()!;
    if (closed.has(current.nodeId)) continue;
    closed.add(current.nodeId);
    visited += 1;
    if (visited > maxVisited) return failure("unreachable", startNodeId, endNodeId, visited);

    if (current.nodeId === endNodeId) {
      return reconstruct(graph, cameFrom, startNodeId, endNodeId, gScore.get(endNodeId) ?? 0);
    }

    for (const arc of graph.adjacency.get(current.nodeId) ?? []) {
      if (closed.has(arc.toNodeId)) continue;
      const edge = graph.edgeById.get(arc.edgeId);
      if (!edge) continue;
      const stepCost = edge.length * edge.costFactor * (profile.perKind[edge.kind] ?? 1);
      const tentative = (gScore.get(current.nodeId) ?? Number.POSITIVE_INFINITY) + stepCost;
      if (tentative >= (gScore.get(arc.toNodeId) ?? Number.POSITIVE_INFINITY)) continue;
      gScore.set(arc.toNodeId, tentative);
      cameFrom.set(arc.toNodeId, { nodeId: current.nodeId, edgeId: edge.id });
      open.push({ nodeId: arc.toNodeId, f: tentative + nodeHeuristic(graph, arc.toNodeId, endNodeId) });
    }
  }

  return failure("no-path", startNodeId, endNodeId, visited);
}

function reconstruct(
  graph: WalkGraph,
  cameFrom: Map<string, { nodeId: string; edgeId: string }>,
  startNodeId: string,
  endNodeId: string,
  cost: number,
): PathResult {
  const nodeIds: string[] = [endNodeId];
  const edgeIds: string[] = [];
  let cursor = endNodeId;
  while (cursor !== startNodeId) {
    const step = cameFrom.get(cursor);
    if (!step) return failure("no-path", startNodeId, endNodeId, 0);
    edgeIds.push(step.edgeId);
    nodeIds.push(step.nodeId);
    cursor = step.nodeId;
  }
  nodeIds.reverse();
  edgeIds.reverse();

  const points: WorldPoint3[] = [];
  let totalDistance = 0;
  const startNode = graph.nodeById.get(startNodeId);
  if (startNode) points.push({ ...startNode.position });
  for (let index = 0; index < edgeIds.length; index++) {
    const edge = graph.edgeById.get(edgeIds[index]);
    if (!edge) continue;
    totalDistance += edge.length;
    const fromNodeId = nodeIds[index];
    const toNodeId = nodeIds[index + 1];
    const forward = edge.fromNodeId === fromNodeId && edge.toNodeId === toNodeId;
    const ordered = forward ? edge.points : [...edge.points].reverse();
    for (let i = 0; i < ordered.length; i++) {
      const point = ordered[i];
      const last = points[points.length - 1];
      if (i === 0 && last && Math.hypot(last.x - point.x, last.y - point.y, last.z - point.z) < 1e-6) continue;
      points.push({ ...point });
    }
  }

  return {
    ok: true,
    nodeIds,
    edgeIds,
    points,
    totalDistance,
    cost,
  };
}

function failure(
  reason: PathFailure["reason"],
  startNodeId: string,
  endNodeId: string,
  visitedNodes: number,
): PathFailure {
  return { ok: false, reason, startNodeId, endNodeId, visitedNodes };
}
