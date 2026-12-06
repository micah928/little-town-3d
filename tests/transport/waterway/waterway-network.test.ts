import { describe, expect, it } from "vitest";
import { generateTown } from "../../../src/world/generation";
import { buildWaterwayGraph, orientedWaterwayPoints } from "../../../src/world/waterway/waterway-network";
import { buildWaterwayNetwork } from "../../../src/world/waterway/waterway-generator";
import { validateWaterway } from "../../../src/world/waterway/waterway-validation";
import { slotsForDock } from "../../../src/world/waterway/dock-slots";
import { riverDistance, riverNormalAtX } from "../../../src/world/river/river-geometry";

const town = generateTown({
  config: { seed: "little-town-001", width: 240, depth: 200, stylePreset: "northern-song-bianjing" },
});
const river = town.river!;
const bridges = town.bridges!;
const docks = town.docks!;

const assets = buildWaterwayNetwork(town);
const network = assets.network;
const graph = buildWaterwayGraph(network);
const laneWidth = Math.round(river.width * 0.56 * 100) / 100;

describe("waterway network", () => {
  it("is deterministic for one seed", () => {
    const again = buildWaterwayNetwork(town);
    expect(again.network.version).toBe(network.version);
    expect(again.network.nodes.length).toBe(network.nodes.length);
    expect(again.network.edges.length).toBe(network.edges.length);
    expect(again.network.slots.map((slot) => slot.id)).toEqual(network.slots.map((slot) => slot.id));
    expect(network.version).toContain("waterway:" + network.nodes.length + ":" + network.edges.length);
  });

  it("passes waterway validation", () => {
    const report = validateWaterway(assets, town);
    expect(report.errors, "errors").toEqual([]);
    expect(report.valid).toBe(true);
    expect(assets.diagnostics.nodeCount).toBe(network.nodes.length);
    expect(assets.diagnostics.edgeCount).toBe(network.edges.length);
    expect(assets.diagnostics.slotCount).toBe(network.slots.length);
    expect(assets.diagnostics.shallowEdgeIds).toEqual([]);
    expect(assets.diagnostics.isolatedNodeIds).toEqual([]);
    expect(assets.diagnostics.slotsOutsideWaterIds).toEqual([]);
    expect(network.nodes.length).toBeGreaterThanOrEqual(8);
    expect(network.edges.length).toBeGreaterThanOrEqual(network.nodes.length - 1);
  });

  it("keeps every edge reference resolvable", () => {
    const nodeIds = new Set(network.nodes.map((node) => node.id));
    for (const edge of network.edges) {
      expect(nodeIds.has(edge.fromNodeId), "from " + edge.id).toBe(true);
      expect(nodeIds.has(edge.toNodeId), "to " + edge.id).toBe(true);
      expect(edge.points.length).toBeGreaterThanOrEqual(2);
      expect(edge.length).toBeGreaterThan(0);
      expect(edge.width).toBeGreaterThan(0);
      expect(edge.depth).toBeGreaterThan(0);
      expect(edge.maxVesselWidth).toBeGreaterThan(0);
      expect(edge.maxVesselLength).toBeGreaterThan(0);
      expect(edge.maxSpeed).toBeGreaterThan(0);
      expect(edge.costFactor).toBeGreaterThanOrEqual(1);
      expect(edge.direction).toBe("bidirectional");
      expect(edge.id).toMatch(/^wa-\d{4}$/);
      const from = graph.nodeById.get(edge.fromNodeId)!;
      expect(from.connectedEdgeIds, edge.id + " back reference").toContain(edge.id);
    }
    expect(new Set(network.edges.map((edge) => edge.id)).size).toBe(network.edges.length);
    expect(new Set(network.nodes.map((node) => node.id)).size).toBe(network.nodes.length);
  });

  it("carves the channel out of the river", () => {
    const channelEdges = network.edges.filter((edge) => edge.costFactor === 1);
    const channelNodes = network.nodes.filter((node) => node.type === "channel");
    const turningAreas = network.nodes.filter((node) => node.type === "turning-area");
    expect(channelEdges.length).toBe(channelNodes.length + turningAreas.length - 1);
    for (const edge of channelEdges) {
      expect(edge.width, edge.id).toBeCloseTo(laneWidth, 6);
      expect(edge.depth, edge.id).toBeCloseTo(Math.round(river.depth * 100) / 100, 6);
      expect(edge.maxSpeed).toBe(2.4);
      expect(edge.bridgeId).toBeUndefined();
    }
    expect(channelNodes.length).toBeGreaterThan(0);
    expect(turningAreas.length).toBe(2);
    expect(laneWidth).toBeLessThan(river.width);
  });

  it("adds two approaches per bridge", () => {
    const approaches = network.edges.filter((edge) => edge.bridgeId !== undefined);
    expect(approaches.length).toBe(bridges.length * 2);
    expect(assets.diagnostics.bridgeApproachCount).toBe(bridges.length * 2);
    const approachNodes = network.nodes.filter((node) => node.type === "bridge-approach");
    expect(approachNodes.length).toBe(approaches.length);
    for (const bridge of bridges) {
      const edges = approaches.filter((edge) => edge.bridgeId === bridge.id);
      expect(edges.length, bridge.id).toBe(2);
      for (const edge of edges) {
        expect(edge.costFactor).toBe(1.15);
        expect(edge.maxSpeed).toBe(1.6);
        expect(edge.direction).toBe("bidirectional");
      }
      const names = edges.flatMap((edge) => [edge.fromNodeId, edge.toNodeId].filter((id) => id.includes(bridge.id)));
      expect(names.sort(), bridge.id + " sides").toEqual([
        "wna-bridge-" + bridge.id + "-north",
        "wna-bridge-" + bridge.id + "-south",
      ]);
    }
  });

  it("hangs a docking slot off every dock", () => {
    expect(network.slots.length).toBe(docks.length);
    for (const slot of network.slots) {
      expect(slot.id).toBe("ds-" + slot.dockId);
      expect(slot.allowedBoatTypes.length).toBeGreaterThan(0);
      expect(slot.width).toBeCloseTo(Math.min(9, laneWidth), 6);
      expect(slot.depth).toBeCloseTo(Math.min(river.depth, 2.2), 2);
      const normal = riverNormalAtX(river, slot.position.x);
      const tangent = { x: normal.z, z: -normal.x };
      const dot = Math.sin(slot.heading) * tangent.x + Math.cos(slot.heading) * tangent.z;
      expect(dot, slot.id + " follows the channel").toBeGreaterThan(0.95);
      expect(Math.sin(slot.heading), slot.id + " faces downstream on both banks").toBeGreaterThan(0);
      expect(graph.nodeById.has(slot.nodeId), slot.id).toBe(true);
      expect(graph.nodeById.get(slot.nodeId)!.type).toBe("dock");
      expect(slotsForDock(network, slot.dockId)).toContain(slot);
    }
    expect(new Set(network.slots.map((slot) => slot.dockId)).size).toBe(network.slots.length);
  });

  it("gives every slot a full berth payload", () => {
    const dockSides = new Map(docks.map((dock) => [dock.id, dock.side]));
    for (const slot of network.slots) {
      const berth = slot.berth;
      const normal = riverNormalAtX(river, slot.position.x);
      const tangent = { x: normal.z, z: -normal.x };
      const direction = berth.approachDirection;
      expect(berth.position.x, slot.id + " berth centre x").toBeCloseTo(slot.position.x, 6);
      expect(berth.position.z, slot.id + " berth centre z").toBeCloseTo(slot.position.z, 6);
      expect(berth.heading, slot.id + " berth heading").toBeCloseTo(slot.heading, 6);
      expect(berth.waterSide, slot.id + " water side").toBe(dockSides.get(slot.dockId));
      expect(berth.berthLength, slot.id + " berth length").toBeGreaterThanOrEqual(20);
      expect(berth.berthLength, slot.id + " berth length").toBeLessThanOrEqual(24);
      expect(berth.berthWidth, slot.id + " berth width").toBeGreaterThanOrEqual(5);
      expect(berth.berthWidth, slot.id + " berth width").toBeLessThanOrEqual(7);
      expect(berth.waterDepth, slot.id + " water depth").toBeCloseTo(Math.min(river.depth, 2.2), 2);
      expect(berth.allowedBoatTypes, slot.id + " hulls").toEqual(slot.allowedBoatTypes);
      expect(berth.reservedBoatId, slot.id + " reservation").toBeNull();
      expect(berth.mooringPositions.length, slot.id + " moorings").toBeGreaterThanOrEqual(2);
      for (const point of berth.mooringPositions) {
        expect(Number.isFinite(point.x) && Number.isFinite(point.z), slot.id + " mooring is finite").toBe(true);
        expect(riverDistance(river, point), slot.id + " mooring stays in the water").toBeLessThan(river.width / 2);
      }
      const unit = Math.hypot(direction.x, direction.z);
      expect(Math.abs(unit - 1), slot.id + " unit approach vector").toBeLessThanOrEqual(0.01);
      expect(direction.x * tangent.x + direction.z * tangent.z, slot.id + " approach follows the channel").toBeGreaterThan(0.99);
      const reach = Math.hypot(slot.position.x - berth.approachPosition.x, slot.position.z - berth.approachPosition.z);
      expect(reach, slot.id + " approach standoff").toBeGreaterThanOrEqual(6);
      expect(reach, slot.id + " approach standoff").toBeLessThanOrEqual(10);
      const behind =
        (slot.position.x - berth.approachPosition.x) * direction.x +
        (slot.position.z - berth.approachPosition.z) * direction.z;
      expect(behind, slot.id + " approach points into the berth").toBeGreaterThan(0);
      expect(riverDistance(river, berth.approachPosition), slot.id + " approach stays in the water").toBeLessThan(river.width / 2);
    }
  });

  it("only lets matching hulls berth", () => {
    const passengerSlots = network.slots.filter((slot) => slot.allowedBoatTypes.includes("passenger"));
    const freightSlots = network.slots.filter((slot) => slot.allowedBoatTypes.includes("caochuan"));
    expect(passengerSlots.length).toBeGreaterThan(0);
    expect(freightSlots.length).toBeGreaterThan(0);
    expect(passengerSlots.length + freightSlots.length).toBe(network.slots.length);
    for (const slot of network.slots) {
      expect(slot.allowedBoatTypes, "shared hulls").toEqual(expect.arrayContaining(["combo", "fishing"]));
      if (slot.allowedBoatTypes.includes("passenger")) {
        expect(slot.allowedBoatTypes).toEqual(["passenger", "combo", "pleasure", "fishing"]);
      } else {
        expect(slot.allowedBoatTypes).toEqual(["caochuan", "freighter", "combo", "fishing"]);
      }
    }
  });

  it("builds a directed graph that mirrors the edge flags", () => {
    expect(graph.adjacency.size).toBe(network.nodes.length);
    for (const edge of network.edges) {
      const forward = (graph.adjacency.get(edge.fromNodeId) ?? []).some(
        (arc) => arc.edge.id === edge.id && arc.to === edge.toNodeId,
      );
      const backward = (graph.adjacency.get(edge.toNodeId) ?? []).some(
        (arc) => arc.edge.id === edge.id && arc.to === edge.fromNodeId,
      );
      expect(forward, edge.id + " forward").toBe(edge.direction !== "backward");
      expect(backward, edge.id + " backward").toBe(edge.direction !== "forward");
    }
    for (const [nodeId, arcs] of graph.adjacency) {
      for (const arc of arcs) {
        expect(arc.cost).toBeCloseTo(arc.edge.length * arc.edge.costFactor, 6);
        expect(graph.nodeById.has(nodeId)).toBe(true);
        expect(graph.nodeById.has(arc.to)).toBe(true);
      }
    }
  });

  it("orients points from the start node", () => {
    const edge = network.edges[0]!;
    expect(orientedWaterwayPoints(edge, edge.fromNodeId)[0]).toEqual(edge.points[0]);
    const reversed = orientedWaterwayPoints(edge, edge.toNodeId);
    expect(reversed[0]).toEqual(edge.points[edge.points.length - 1]);
    expect(reversed[reversed.length - 1]).toEqual(edge.points[0]);
    expect(orientedWaterwayPoints(edge, edge.fromNodeId)).toBe(edge.points);
  });

  it("finds the nearest navigable node", () => {
    const node = network.nodes.find((candidate) => candidate.type === "channel")!;
    const nearest = graph.nearestNode({ x: node.position.x + 1, z: node.position.z + 1 });
    expect(nearest?.id).toBe(node.id);
    expect(nearest?.type).toBe("channel");
    expect(graph.nearestNode({ x: 1e6, z: 1e6 }, () => false)).toBeNull();
    expect(graph.nearestNode({ x: 1e6, z: 1e6 })).not.toBeNull();
  });
});
