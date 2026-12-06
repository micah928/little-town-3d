import { describe, expect, it } from "vitest";
import { generateTown } from "../../src/world/generation";
import { buildWalkNetwork } from "../../src/world/navigation/walk-network-generator";
import { buildTransportGraph, loadingZoneById, orientedPoints } from "../../src/world/transport/transport-network";
import { buildTransportNetwork } from "../../src/world/transport/transport-network-generator";
import { bridgeVehicleAccess, validateTransportNetwork } from "../../src/world/transport/transport-edge-validator";
import { VEHICLE_WIDTH } from "../../src/world/transport/transport-types";
import type { TransportEdgeKind } from "../../src/world/transport/transport-types";

const town = generateTown({
  config: { seed: "little-town-001", width: 240, depth: 200, stylePreset: "northern-song-bianjing" },
});
const bridges = town.bridges!;

const walk = buildWalkNetwork(town);
const assets = buildTransportNetwork(town, walk);
const network = assets.network;
const graph = buildTransportGraph(network);

const KINDS: TransportEdgeKind[] = ["street", "alley", "riverside", "bridge", "plaza", "loading-zone"];

describe("transport network generation", () => {
  it("is deterministic for one seed", () => {
    const again = buildTransportNetwork(town, buildWalkNetwork(town));
    expect(again.network.version).toBe(network.version);
    expect(again.network.nodes.length).toBe(network.nodes.length);
    expect(again.network.edges.length).toBe(network.edges.length);
    expect(again.network.loadingZones.length).toBe(network.loadingZones.length);
    expect(again.network.version).toContain("transport:" + network.nodes.length + ":" + network.edges.length);
  });

  it("passes its own validator", () => {
    const report = validateTransportNetwork(assets, town);
    expect(report.errors, "errors").toEqual([]);
    expect(report.valid).toBe(true);
  });

  it("keeps every reference resolvable", () => {
    const nodeIds = new Set(network.nodes.map((node) => node.id));
    const edgeIds = new Set(network.edges.map((edge) => edge.id));
    expect(nodeIds.size, "unique node ids").toBe(network.nodes.length);
    expect(edgeIds.size, "unique edge ids").toBe(network.edges.length);
    for (const edge of network.edges) {
      expect(nodeIds.has(edge.fromNodeId), "from " + edge.id).toBe(true);
      expect(nodeIds.has(edge.toNodeId), "to " + edge.id).toBe(true);
      expect(edge.points.length, "points " + edge.id).toBeGreaterThanOrEqual(2);
      expect(edge.id).toMatch(/^te-\d{4}$/);
    }
    for (const node of network.nodes) {
      for (const edgeId of node.connectedEdgeIds) {
        expect(edgeIds.has(edgeId), "connected edge " + edgeId).toBe(true);
      }
    }
  });

  it("keeps geometry finite and inside the town box", () => {
    const halfWidth = town.config.width / 2;
    const halfDepth = town.config.depth / 2;
    for (const edge of network.edges) {
      expect(Number.isFinite(edge.length) && edge.length > 0, "length " + edge.id).toBe(true);
      expect(edge.length).toBeCloseTo(sumLength(edge.points), 2);
      for (const point of edge.points) {
        expect(Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.z)).toBe(true);
        expect(Math.abs(point.x)).toBeLessThanOrEqual(halfWidth + 1e-6);
        expect(Math.abs(point.z)).toBeLessThanOrEqual(halfDepth + 1e-6);
      }
    }
  });

  it("derives restrictions from the usable carriageway", () => {
    for (const edge of network.edges) {
      expect(edge.maxVehicleWidth).toBeLessThan(edge.width);
      expect(edge.allowedVehicleTypes.length, "allowed " + edge.id).toBeGreaterThan(0);
      for (const type of edge.allowedVehicleTypes) {
        expect(VEHICLE_WIDTH[type], type + " on " + edge.id).toBeLessThanOrEqual(edge.maxVehicleWidth + 1e-6);
      }
      expect(edge.isNarrow).toBe(edge.maxVehicleWidth < 2.2);
      expect(edge.costFactor).toBeGreaterThanOrEqual(1);
      expect(edge.maxSpeed).toBeGreaterThan(0);
    }
  });

  it("covers the road hierarchy", () => {
    const counts = countBy(network.edges.map((edge) => edge.kind));
    for (const kind of KINDS) {
      expect(counts[kind] ?? 0, "kind " + kind).toBeGreaterThan(0);
    }
    expect(counts["bridge"], "one deck per bridge").toBe(bridges.length);
    // A berth whose gate lands on a street node merges into that node, so a zone
    // does not always own a dedicated spur; the zone-to-node check below covers it.
    expect(counts["loading-zone"], "loading spurs").toBeGreaterThan(0);
  });

  it("attaches loading zones to real owners", () => {
    expect(network.loadingZones.length).toBeGreaterThan(10);
    const nodeIds = new Set(network.nodes.map((node) => node.id));
    const ownerKinds = new Set(network.loadingZones.map((zone) => zone.ownerKind));
    expect(ownerKinds.has("dock")).toBe(true);
    expect(ownerKinds.has("shop")).toBe(true);
    for (const zone of network.loadingZones) {
      expect(nodeIds.has(zone.nodeId), zone.id).toBe(true);
      expect(loadingZoneById(network, zone.id)).toBe(zone);
      expect(loadingZoneById(network, zone.ownerId)).toBe(zone);
      expect(loadingZoneById(network, "nope")).toBeNull();
      expect(zone.label.length).toBeGreaterThan(0);
    }
  });

  it("builds an adjacency that only carries admitted vehicles", () => {
    const adjacency = graph.adjacencyFor("ox_cart");
    expect(adjacency.size).toBeGreaterThan(0);
    expect(graph.adjacencyFor("ox_cart"), "memoised").toBe(adjacency);
    for (const [nodeId, arcs] of adjacency) {
      expect(graph.nodeById.has(nodeId)).toBe(true);
      for (const arc of arcs) {
        expect(graph.nodeById.has(arc.to), "arc target " + arc.to).toBe(true);
        expect(arc.edge.allowedVehicleTypes).toContain("ox_cart");
        expect(arc.cost).toBeCloseTo(arc.edge.length * arc.edge.costFactor, 6);
        expect([arc.edge.fromNodeId, arc.edge.toNodeId]).toContain(arc.to);
      }
    }
    const narrowOnly = graph.adjacencyFor("camel_caravan");
    expect(narrowOnly.size, "a camel caravan reaches less of the town").toBeLessThanOrEqual(adjacency.size);
  });

  it("orients an edge from whichever end is the start", () => {
    const edge = network.edges.find((candidate) => candidate.kind === "street")!;
    const forward = orientedPoints(edge, edge.fromNodeId);
    const backward = orientedPoints(edge, edge.toNodeId);
    expect(forward[0]).toEqual(edge.points[0]);
    expect(backward[0]).toEqual(edge.points[edge.points.length - 1]);
    expect(backward[backward.length - 1]).toEqual(edge.points[0]);
    expect(orientedPoints(edge, "not-an-end"), "any other start reverses").toEqual(backward);
    expect(orientedPoints(edge, edge.fromNodeId)).toBe(edge.points);
  });

  it("finds the nearest node and skips isolated ones", () => {
    const target = network.nodes.find((node) => node.connectedEdgeIds.length > 0)!;
    const near = graph.nearestNode({ x: target.position.x + 0.4, z: target.position.z - 0.3 });
    expect(near?.id).toBe(target.id);
    expect(graph.nearestNode({ x: 1e6, z: 1e6 }, () => false)).toBeNull();
  });

  it("reads bridge access per bridge", () => {
    for (const bridge of bridges) {
      const access = bridgeVehicleAccess(network.edges, bridge.id);
      expect(access.length, bridge.id).toBeGreaterThan(0);
    }
    expect(bridgeVehicleAccess(network.edges, "missing-bridge")).toEqual([]);
  });

  it("records its diagnostics", () => {
    expect(assets.diagnostics.nodeCount).toBe(network.nodes.length);
    expect(assets.diagnostics.edgeCount).toBe(network.edges.length);
    expect(assets.diagnostics.loadingZoneCount).toBe(network.loadingZones.length);
    expect(assets.diagnostics.bridgeEdgeCount).toBe(bridges.length);
    expect(assets.diagnostics.isolatedNodeIds).toEqual([]);
    expect(assets.diagnostics.waterCrossingEdgeIds).toEqual([]);
    expect(assets.diagnostics.unreachableLoadingZoneIds).toEqual([]);
    expect(assets.diagnostics.narrowEdgeCount).toBe(network.edges.filter((edge) => edge.isNarrow).length);
    expect(network.nodes.length).toBeGreaterThanOrEqual(8);
    expect(network.edges.length).toBeGreaterThanOrEqual(network.nodes.length - 1);
  });
});

function sumLength(points: { x: number; y: number; z: number }[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]!;
    const b = points[i]!;
    total += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }
  return total;
}

function countBy(values: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const value of values) {
    counts[value] = (counts[value] ?? 0) + 1;
  }
  return counts;
}
