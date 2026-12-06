import { describe, expect, it } from "vitest";
import { generateTown } from "../../src/world/generation";
import type { WalkEdge, WalkNetwork, WalkNode } from "../../src/world/navigation/navigation-types";
import { buildWalkGraph, nodeHeuristic, nodePosition } from "../../src/world/navigation/walk-network";
import { buildWalkNetwork } from "../../src/world/navigation/walk-network-generator";
import { astar } from "../../src/simulation/navigation/astar";
import { DEFAULT_COST_PROFILE } from "../../src/simulation/navigation/pathfinding-types";

const town = generateTown({
  config: { seed: "little-town-001", width: 240, depth: 200, stylePreset: "northern-song-bianjing" },
});
const assets = buildWalkNetwork(town);
const graph = buildWalkGraph(assets.network);
const startNodeId = assets.entrances[0].connectedWalkNodeId;
const endNodeId = assets.entrances[assets.entrances.length - 1].connectedWalkNodeId;

function makeNode(id: string, x: number, z: number): WalkNode {
  return { id, position: { x, y: 0, z }, type: "street", layer: 0, connectedEdgeIds: [] };
}

function link(id: string, a: WalkNode, b: WalkNode): WalkEdge {
  const length = Math.hypot(b.position.x - a.position.x, b.position.y - a.position.y, b.position.z - a.position.z);
  a.connectedEdgeIds.push(id);
  b.connectedEdgeIds.push(id);
  return {
    id,
    fromNodeId: a.id,
    toNodeId: b.id,
    points: [{ ...a.position }, { ...b.position }],
    width: 4,
    length,
    kind: "street",
    surface: "earth",
    accessible: true,
    costFactor: 1,
  };
}

function makeGraph(): ReturnType<typeof buildWalkGraph> {
  const a = makeNode("a", 0, 0);
  const b = makeNode("b", 10, 0);
  const c = makeNode("c", 100, 0);
  const d = makeNode("d", 110, 0);
  const network: WalkNetwork = {
    version: "synthetic:disconnected",
    nodes: [a, b, c, d],
    edges: [link("e1", a, b), link("e2", c, d)],
  };
  return buildWalkGraph(network);
}

function polylineLength(points: { x: number; y: number; z: number }[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    total += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }
  return total;
}

describe("A* pathfinding", () => {
  it("returns a complete route between two walk nodes", () => {
    const result = astar(graph, startNodeId, endNodeId);
    expect(result.ok, "route " + startNodeId + " -> " + endNodeId).toBe(true);
    if (!result.ok) return;
    expect(result.nodeIds[0], "first node").toBe(startNodeId);
    expect(result.nodeIds[result.nodeIds.length - 1], "last node").toBe(endNodeId);
    expect(result.edgeIds.length, "edge count matches nodes").toBe(result.nodeIds.length - 1);
    expect(result.points.length, "point count at least node count").toBeGreaterThanOrEqual(result.nodeIds.length);
    expect(result.totalDistance, "total distance").toBeGreaterThan(0);
    expect(result.cost, "cost").toBeGreaterThanOrEqual(result.totalDistance);
  });

  it("is deterministic for identical input", () => {
    const first = astar(graph, startNodeId, endNodeId);
    const second = astar(graph, startNodeId, endNodeId);
    expect(second, "second run").toEqual(first);
  });

  it("keeps the cost above the straight-line lower bound", () => {
    const straight = nodeHeuristic(graph, startNodeId, endNodeId);
    const result = astar(graph, startNodeId, endNodeId);
    expect(result.ok, "route exists").toBe(true);
    if (!result.ok) return;
    expect(straight, "straight line bound").toBeGreaterThan(0);
    expect(result.cost, "cost vs straight line").toBeGreaterThanOrEqual(straight - 1e-9);
    expect(result.totalDistance, "distance vs straight line").toBeGreaterThanOrEqual(straight - 1e-9);
  });

  it("traces the node path with a continuous polyline", () => {
    const result = astar(graph, startNodeId, endNodeId);
    expect(result.ok, "route exists").toBe(true);
    if (!result.ok) return;
    const from = nodePosition(graph, startNodeId);
    const to = nodePosition(graph, endNodeId);
    expect(from, "start position").not.toBeNull();
    expect(to, "end position").not.toBeNull();
    const first = result.points[0];
    const last = result.points[result.points.length - 1];
    expect(Math.hypot(first.x - (from?.x ?? 0), first.z - (from?.z ?? 0)), "first point on start").toBeLessThan(0.01);
    expect(Math.hypot(last.x - (to?.x ?? 0), last.z - (to?.z ?? 0)), "last point on target").toBeLessThan(0.01);
    expect(
      Math.abs(polylineLength(result.points) - result.totalDistance),
      "polyline vs total distance",
    ).toBeLessThan(0.1);
  });

  it("charges each edge with its cost factor", () => {
    const result = astar(graph, startNodeId, endNodeId);
    expect(result.ok, "route exists").toBe(true);
    if (!result.ok) return;
    let expectedCost = 0;
    for (const edgeId of result.edgeIds) {
      const edge = graph.edgeById.get(edgeId);
      expect(edge, "edge " + edgeId + " exists").toBeDefined();
      if (!edge) continue;
      expectedCost += edge.length * edge.costFactor * DEFAULT_COST_PROFILE.perKind[edge.kind];
    }
    expect(result.cost, "cost sum").toBeCloseTo(expectedCost, 6);
  });

  it("rejects an unknown start node", () => {
    const result = astar(graph, "wn-missing", endNodeId);
    expect(result.ok, "unknown start must fail").toBe(false);
    if (result.ok) return;
    expect(result.reason, "failure reason").toBe("unknown-start");
  });

  it("rejects an unknown target node", () => {
    const result = astar(graph, startNodeId, "wn-missing");
    expect(result.ok, "unknown target must fail").toBe(false);
    if (result.ok) return;
    expect(result.reason, "failure reason").toBe("unknown-target");
  });

  it("reports no-path between disconnected components", () => {
    const result = astar(makeGraph(), "a", "c");
    expect(result.ok, "disconnected route must fail").toBe(false);
    if (result.ok) return;
    expect(result.reason, "failure reason").toBe("no-path");
    expect(result.visitedNodes, "visited nodes").toBeGreaterThan(0);
  });

  it("reports unreachable when the visit budget runs out", () => {
    const result = astar(graph, startNodeId, endNodeId, { maxVisited: 1 });
    expect(result.ok, "budget exhaustion must fail").toBe(false);
    if (result.ok) return;
    expect(result.reason, "failure reason").toBe("unreachable");
  });

  it("returns a single point when start equals target", () => {
    const result = astar(graph, startNodeId, startNodeId);
    expect(result.ok, "same node route").toBe(true);
    if (!result.ok) return;
    expect(result.nodeIds, "node ids").toEqual([startNodeId]);
    expect(result.edgeIds, "edge ids").toEqual([]);
    expect(result.points.length, "single point").toBe(1);
    expect(result.points[0].x, "point x").toBeCloseTo(nodePosition(graph, startNodeId)?.x ?? Number.NaN, 9);
    expect(result.totalDistance, "distance").toBe(0);
    expect(result.cost, "cost").toBe(0);
  });
});
