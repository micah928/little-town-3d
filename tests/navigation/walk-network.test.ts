import { describe, expect, it } from "vitest";
import type { WorldPoint3 } from "../../src/world/coordinates";
import { generateTown } from "../../src/world/generation";
import {
  buildWalkGraph,
  nearestWalkNode,
  nodePosition,
  sampleEdgePoints,
  walkEdgesOf,
} from "../../src/world/navigation/walk-network";
import { buildWalkNetwork } from "../../src/world/navigation/walk-network-generator";
import { planCourtyardPath } from "../../src/world/navigation/courtyard-path-generator";
import { validateWalkNetwork } from "../../src/world/navigation/walk-network-validator";

const town = generateTown({
  config: { seed: "little-town-001", width: 240, depth: 200, stylePreset: "northern-song-bianjing" },
});
const assets = buildWalkNetwork(town);
const network = assets.network;
const graph = buildWalkGraph(network);

const WIDTH_RANGES: Record<string, readonly [number, number]> = {
  street: [3, 12],
  alley: [2.4, 6],
  riverside: [2.4, 6],
  bridge: [4, 6],
  plaza: [1.5, 6],
  courtyard: [2, 4],
  "entrance-connector": [1.2, 3],
  "dock-connector": [1.2, 4],
};

function polylineLength(points: WorldPoint3[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    total += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }
  return total;
}

describe("walk network generation", () => {
  it("creates a connected network with nodes and edges", () => {
    expect(network.nodes.length, "node count").toBeGreaterThan(0);
    expect(network.edges.length, "edge count").toBeGreaterThan(0);
    expect(network.edges.length, "edges >= nodes - 1").toBeGreaterThanOrEqual(network.nodes.length - 1);
    expect(network.version, "version names the seed").toContain(town.seed);
  });

  it("gives every node and edge a unique id", () => {
    const nodeIds = new Set(network.nodes.map((node) => node.id));
    const edgeIds = new Set(network.edges.map((edge) => edge.id));
    expect(nodeIds.size, "unique node ids").toBe(network.nodes.length);
    expect(edgeIds.size, "unique edge ids").toBe(network.edges.length);
  });

  it("resolves every edge endpoint and registers it on both nodes", () => {
    const nodeById = new Map(network.nodes.map((node) => [node.id, node] as const));
    for (const edge of network.edges) {
      const from = nodeById.get(edge.fromNodeId);
      const to = nodeById.get(edge.toNodeId);
      expect(from, "edge " + edge.id + " from node exists").toBeDefined();
      expect(to, "edge " + edge.id + " to node exists").toBeDefined();
      expect(from?.connectedEdgeIds, "edge " + edge.id + " registered on from node").toContain(edge.id);
      expect(to?.connectedEdgeIds, "edge " + edge.id + " registered on to node").toContain(edge.id);
    }
    for (const node of network.nodes) {
      for (const edgeId of node.connectedEdgeIds) {
        const edge = graph.edgeById.get(edgeId);
        expect(edge, "node " + node.id + " lists edge " + edgeId).toBeDefined();
        expect(
          edge?.fromNodeId === node.id || edge?.toNodeId === node.id,
          "node " + node.id + " touches edge " + edgeId,
        ).toBe(true);
      }
    }
  });

  it("has no isolated node", () => {
    const isolated = network.nodes.filter((node) => node.connectedEdgeIds.length === 0);
    expect(isolated.map((node) => node.id), "isolated nodes").toEqual([]);
    expect(assets.diagnostics.isolatedNodeIds, "diagnostic isolated nodes").toEqual([]);
    for (const node of network.nodes) {
      expect(walkEdgesOf(graph, node.id).length, "walkable edges at " + node.id).toBeGreaterThan(0);
    }
  });

  it("keeps every numeric field finite", () => {
    for (const node of network.nodes) {
      const p = node.position;
      expect(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z), "node " + node.id + " position").toBe(true);
    }
    for (const edge of network.edges) {
      expect(Number.isFinite(edge.length), "edge " + edge.id + " length").toBe(true);
      expect(Number.isFinite(edge.width), "edge " + edge.id + " width").toBe(true);
      expect(Number.isFinite(edge.costFactor), "edge " + edge.id + " cost factor").toBe(true);
      for (const point of edge.points) {
        expect(
          Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.z),
          "edge " + edge.id + " point",
        ).toBe(true);
      }
    }
  });

  it("serializes to JSON without loss", () => {
    const json = JSON.stringify(network);
    expect(json, "network JSON holds a NaN hole").not.toContain("null");
    const roundTripped = JSON.parse(json) as typeof network;
    expect(JSON.stringify(roundTripped), "round-trip JSON").toBe(json);
  });

  it("keeps every edge length positive and close to its polyline", () => {
    for (const edge of network.edges) {
      expect(edge.length, "edge " + edge.id + " length").toBeGreaterThan(0);
      const measured = polylineLength(edge.points);
      expect(measured, "edge " + edge.id + " polyline length").toBeGreaterThan(0);
      expect(
        Math.abs(measured - edge.length),
        "edge " + edge.id + " length drift: stored " + edge.length + " vs measured " + measured,
      ).toBeLessThan(0.1);
      expect(edge.costFactor, "edge " + edge.id + " cost factor").toBeGreaterThanOrEqual(1);
    }
  });

  it("anchors every edge on its endpoint nodes", () => {
    for (const edge of network.edges) {
      expect(edge.points.length, "edge " + edge.id + " point count").toBeGreaterThanOrEqual(2);
      const from = nodePosition(graph, edge.fromNodeId);
      const to = nodePosition(graph, edge.toNodeId);
      expect(from, "edge " + edge.id + " from position").not.toBeNull();
      expect(to, "edge " + edge.id + " to position").not.toBeNull();
      const first = edge.points[0];
      const last = edge.points[edge.points.length - 1];
      expect(
        Math.hypot(first.x - (from?.x ?? 0), first.y - (from?.y ?? 0), first.z - (from?.z ?? 0)),
        "edge " + edge.id + " first point on from node",
      ).toBeLessThan(0.05);
      expect(
        Math.hypot(last.x - (to?.x ?? 0), last.y - (to?.y ?? 0), last.z - (to?.z ?? 0)),
        "edge " + edge.id + " last point on to node",
      ).toBeLessThan(0.05);
    }
  });

  it("keeps every edge width inside its kind range", () => {
    for (const edge of network.edges) {
      const range = WIDTH_RANGES[edge.kind];
      expect(range, "width range for kind " + edge.kind).toBeDefined();
      if (!range) continue;
      expect(
        edge.width,
        "edge " + edge.id + " kind " + edge.kind + " width " + edge.width,
      ).toBeGreaterThanOrEqual(range[0] - 1e-9);
      expect(
        edge.width,
        "edge " + edge.id + " kind " + edge.kind + " width " + edge.width,
      ).toBeLessThanOrEqual(range[1] + 1e-9);
    }
  });

  it("reports diagnostics that match the network", () => {
    const diagnostics = assets.diagnostics;
    expect(diagnostics.nodeCount, "diagnostic node count").toBe(network.nodes.length);
    expect(diagnostics.edgeCount, "diagnostic edge count").toBe(network.edges.length);
    expect(diagnostics.entranceCount, "diagnostic entrance count").toBe(assets.entrances.length);
    expect(diagnostics.bridgeEdgeCount, "diagnostic bridge edge count").toBe(
      network.edges.filter((edge) => edge.kind === "bridge").length,
    );
    expect(diagnostics.riversideEdgeCount, "diagnostic riverside edge count").toBe(
      network.edges.filter((edge) => edge.kind === "riverside").length,
    );
    expect(diagnostics.riverCrossingEdgeIds, "river crossing edges").toEqual([]);
    expect(diagnostics.unconnectedBuildingIds, "unconnected buildings").toEqual([]);
  });

  it("wires every walled compound into the walk graph", () => {
    const compounds = town.buildings.filter((building) => building.historical?.compound);
    expect(compounds.length, "walled compounds").toBe(6);
    const planned = compounds.reduce((total, building) => total + (planCourtyardPath(building)?.edges.length ?? 0), 0);
    const courtyard = network.edges.filter((edge) => edge.kind === "courtyard");
    expect(courtyard.length, "courtyard edges").toBe(planned);
    expect(
      network.nodes.filter((node) => node.type === "courtyard").length,
      "yard hub nodes",
    ).toBe(compounds.length);
    for (const edge of courtyard) {
      expect(edge.width, "courtyard edge " + edge.id + " width").toBeGreaterThanOrEqual(2);
      expect(edge.width, "courtyard edge " + edge.id + " width").toBeLessThanOrEqual(4);
    }
  });

  it("reaches every courtyard door from the street", () => {
    const compounds = town.buildings.filter((building) => building.historical?.compound);
    const nodeAt = (point: { x: number; z: number }) =>
      network.nodes.find(
        (node) => Math.hypot(node.position.x - point.x, node.position.z - point.z) < 0.05,
      );
    for (const building of compounds) {
      const path = planCourtyardPath(building);
      const entrance = assets.entrances.find((entry) => entry.buildingId === building.id);
      expect(path, building.id + " courtyard plan").not.toBeNull();
      expect(entrance, building.id + " street entrance").toBeDefined();
      if (!path || !entrance) continue;
      const seen = new Set<string>([entrance.connectedWalkNodeId]);
      const stack = [entrance.connectedWalkNodeId];
      while (stack.length > 0) {
        for (const arc of walkEdgesOf(graph, stack.pop()!)) {
          if (seen.has(arc.toNodeId)) continue;
          seen.add(arc.toNodeId);
          stack.push(arc.toNodeId);
        }
      }
      for (const node of path.nodes) {
        const wired = nodeAt(node);
        expect(wired, building.id + " " + node.type + " node on the graph").toBeDefined();
        expect(seen.has(wired!.id), building.id + " " + node.type + " reachable from the gate").toBe(true);
      }
    }
  });

  it("passes the walk network validator", () => {
    const result = validateWalkNetwork(assets, town);
    expect(result.errors, "validator errors").toEqual([]);
    expect(result.warnings, "validator warnings").toEqual([]);
    expect(result.valid, "validator verdict").toBe(true);
  });

  it("traverses the graph through its helpers", () => {
    const node = network.nodes[0];
    const nearest = nearestWalkNode(graph, { x: node.position.x, z: node.position.z });
    expect(nearest?.id, "nearest node to " + node.id).toBe(node.id);
    const longest = network.edges.reduce((best, edge) => (edge.length > best.length ? edge : best));
    const sampled = sampleEdgePoints(longest, 1);
    expect(sampled.length, "sampled points for " + longest.id).toBeGreaterThanOrEqual(longest.points.length);
    expect(sampled[0], "sample start on " + longest.id).toEqual({ ...longest.points[0] });
    expect(sampled[sampled.length - 1], "sample end on " + longest.id).toEqual({
      ...longest.points[longest.points.length - 1],
    });
  });
});
