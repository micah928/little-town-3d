import { describe, expect, it } from "vitest";
import { generateTown } from "../../../src/world/generation";
import { boatPreset } from "../../../src/world/boats/boat-presets";
import { buildWaterwayNetwork } from "../../../src/world/waterway/waterway-generator";
import { buildWaterwayGraph } from "../../../src/world/waterway/waterway-network";
import { laneOffset } from "../../../src/world/waterway/navigation-lanes";
import type { WaterwayEdge, WaterwayNetwork, WaterwayNode } from "../../../src/world/waterway/waterway-types";
import { buildBoatRoute, findBoatPath } from "../../../src/simulation/boats/boat-navigation";

const town = generateTown({
  config: { seed: "little-town-001", width: 240, depth: 200, stylePreset: "northern-song-bianjing" },
});
const network = buildWaterwayNetwork(town).network;
const graph = buildWaterwayGraph(network);
const caochuan = boatPreset("caochuan");

const channelNodes = network.nodes.filter((node) => node.type === "channel").sort((a, b) => a.position.x - b.position.x);
const west = channelNodes[0]!;
const east = channelNodes[channelNodes.length - 1]!;

function node(id: string, x: number, z: number): WaterwayNode {
  return { id, position: { x, y: 0, z }, type: "channel", connectedEdgeIds: [] };
}

function edge(id: string, from: string, to: string, depth: number, width: number): WaterwayEdge {
  return {
    id,
    fromNodeId: from,
    toNodeId: to,
    points: [],
    length: 10,
    width,
    depth,
    direction: "bidirectional",
    maxVesselWidth: 5,
    maxVesselLength: 20,
    maxSpeed: 2,
    costFactor: 1,
  };
}

describe("boat pathfinding", () => {
  it("finds a lane from the west reach to the east reach", () => {
    const result = findBoatPath(graph, caochuan, west.id, east.id);
    expect(result.ok, "path found").toBe(true);
    if (!result.ok) return;
    expect(result.nodeIds[0]).toBe(west.id);
    expect(result.nodeIds[result.nodeIds.length - 1]).toBe(east.id);
    expect(result.edgeIds.length).toBe(result.nodeIds.length - 1);
    expect(result.distance).toBeGreaterThan(0);
    expect(result.laneWidth).toBeGreaterThan(0);
    expect(result.points.length).toBeGreaterThanOrEqual(result.nodeIds.length);
    for (const point of result.points) {
      expect(Number.isFinite(point.x) && Number.isFinite(point.z)).toBe(true);
    }
    for (const edgeId of result.edgeIds) {
      expect(graph.edgeById.has(edgeId), edgeId).toBe(true);
    }
  });

  it("is deterministic and mirrors the lane width", () => {
    const first = findBoatPath(graph, caochuan, west.id, east.id);
    const second = findBoatPath(graph, caochuan, west.id, east.id);
    expect(second).toEqual(first);
    if (!first.ok) return;
    const widths = first.edgeIds.map((edgeId) => graph.edgeById.get(edgeId)!.width);
    expect(first.laneWidth).toBeCloseTo(laneOffset(Math.min(...widths)), 2);
  });

  it("reports unknown endpoints", () => {
    const start = findBoatPath(graph, caochuan, "wna-ghost", east.id);
    expect(start.ok).toBe(false);
    if (!start.ok) expect(start.reason).toBe("unknown-start");
    const target = findBoatPath(graph, caochuan, west.id, "wna-ghost");
    expect(target.ok).toBe(false);
    if (!target.ok) expect(target.reason).toBe("unknown-target");
  });

  it("refuses water shallower than the draught", () => {
    const shallow: WaterwayNetwork = {
      version: "test:shallow",
      nodes: [node("a", 0, 0), node("b", 0, 10)],
      edges: [edge("e-shallow", "a", "b", caochuan.draft + 0.1, 20)],
      slots: [],
    };
    const result = findBoatPath(buildWaterwayGraph(shallow), caochuan, "a", "b");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("too-shallow");
  });

  it("refuses a channel narrower than the hull", () => {
    const narrow: WaterwayNetwork = {
      version: "test:narrow",
      nodes: [node("a", 0, 0), node("b", 0, 10)],
      edges: [edge("e-narrow", "a", "b", 4, caochuan.width + 0.5)],
      slots: [],
    };
    const result = findBoatPath(buildWaterwayGraph(narrow), caochuan, "a", "b");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("no-path");
  });

  it("builds a boat route with an ETA", () => {
    const path = findBoatPath(graph, caochuan, west.id, east.id);
    if (!path.ok) throw new Error("expected a lane");
    const route = buildBoatRoute({
      boatId: "bt-001",
      startNodeId: west.id,
      targetNodeId: east.id,
      path,
      speed: caochuan.speed,
    });
    expect(route.id).toMatch(/^br-\d{4,}$/);
    expect(route.boatId).toBe("bt-001");
    expect(route.totalDistance).toBe(path.distance);
    expect(route.nodeIds).toEqual(path.nodeIds);
    expect(route.edgeIds).toEqual(path.edgeIds);
    expect(route.estimatedTravelSeconds).toBeCloseTo(Math.round((path.distance / caochuan.speed) * 10) / 10, 1);
    expect(route.estimatedTravelSeconds).toBeGreaterThan(0);
  });

  it("floors the speed used for the ETA", () => {
    const path = findBoatPath(graph, caochuan, west.id, east.id);
    if (!path.ok) throw new Error("expected a lane");
    const slow = buildBoatRoute({ boatId: "bt-9", startNodeId: west.id, targetNodeId: east.id, path, speed: 0 });
    expect(slow.estimatedTravelSeconds).toBeCloseTo(Math.round((path.distance / 0.3) * 10) / 10, 1);
    expect(slow.estimatedTravelSeconds).toBeGreaterThan(path.distance);
  });

  it("does not let a shallow boat reach the far bank", () => {
    const mixed: WaterwayNetwork = {
      version: "test:mixed",
      nodes: [node("a", 0, 0), node("b", 0, 10), node("c", 0, 20)],
      edges: [edge("e1", "a", "b", 4, 20), edge("e2", "b", "c", 0.4, 20)],
      slots: [],
    };
    const result = findBoatPath(buildWaterwayGraph(mixed), caochuan, "a", "c");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("too-shallow");
  });
});
