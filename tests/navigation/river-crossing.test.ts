import { describe, expect, it } from "vitest";
import type { WorldPoint3 } from "../../src/world/coordinates";
import { generateTown } from "../../src/world/generation";
import type { WalkEdge, WalkNetwork, WalkNode } from "../../src/world/navigation/navigation-types";
import type { WalkGraph } from "../../src/world/navigation/walk-network";
import { buildWalkGraph, walkEdgesOf } from "../../src/world/navigation/walk-network";
import { buildWalkNetwork } from "../../src/world/navigation/walk-network-generator";
import { riverCenterAtX, riverDistance } from "../../src/world/river/river-geometry";
import type { Bridge, RiverSystem } from "../../src/world/types";
import { astar } from "../../src/simulation/navigation/astar";

const town = generateTown({
  config: { seed: "little-town-001", width: 240, depth: 200, stylePreset: "northern-song-bianjing" },
});

function requireRiver(): RiverSystem {
  if (!town.river) throw new Error("bianjing town must generate a river");
  return town.river;
}

const river = requireRiver();
const bridges: Bridge[] = town.bridges ?? [];
const assets = buildWalkNetwork(town);
const network = assets.network;
const graph = buildWalkGraph(network);
const nodeById = new Map(network.nodes.map((node) => [node.id, node] as const));
const waterHalfWidth = river.width / 2;

function sampleEdge(edge: WalkEdge, step = 2): WorldPoint3[] {
  const samples: WorldPoint3[] = [];
  for (let i = 1; i < edge.points.length; i += 1) {
    const a = edge.points[i - 1];
    const b = edge.points[i];
    const length = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    const count = Math.max(1, Math.ceil(length / step));
    for (let k = 0; k < count; k += 1) {
      const t = k / count;
      samples.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
    }
  }
  const last = edge.points[edge.points.length - 1];
  samples.push({ ...last });
  return samples;
}

function minimumRiverDistance(edge: WalkEdge): { distance: number; point: WorldPoint3 } {
  let best = Number.POSITIVE_INFINITY;
  let point = edge.points[0];
  for (const sample of sampleEdge(edge)) {
    const distance = riverDistance(river, { x: sample.x, z: sample.z });
    if (distance < best) {
      best = distance;
      point = sample;
    }
  }
  return { distance: best, point };
}

function near(a: WorldPoint3, b: { x: number; z: number }): boolean {
  return Math.hypot(a.x - b.x, a.z - b.z) < 0.05;
}

function deckEdgeFor(bridge: Bridge): WalkEdge | undefined {
  return network.edges.find((edge) => {
    if (edge.kind !== "bridge") return false;
    const from = nodeById.get(edge.fromNodeId);
    const to = nodeById.get(edge.toNodeId);
    if (!from || !to) return false;
    return (
      (near(from.position, bridge.start) && near(to.position, bridge.end)) ||
      (near(from.position, bridge.end) && near(to.position, bridge.start))
    );
  });
}

function extremeNode(direction: 1 | -1): WalkNode {
  return network.nodes.reduce((best, node) =>
    direction * node.position.z > direction * best.position.z ? node : best,
  );
}

function componentCount(target: WalkGraph): number {
  const seen = new Set<string>();
  let count = 0;
  for (const node of target.network.nodes) {
    if (seen.has(node.id)) continue;
    count += 1;
    seen.add(node.id);
    const stack = [node.id];
    while (stack.length > 0) {
      const current = stack.pop();
      if (!current) continue;
      for (const arc of walkEdgesOf(target, current)) {
        if (!seen.has(arc.toNodeId)) {
          seen.add(arc.toNodeId);
          stack.push(arc.toNodeId);
        }
      }
    }
  }
  return count;
}

describe("river crossing constraints", () => {
  it("keeps every non-bridge edge dry", () => {
    for (const edge of network.edges) {
      if (edge.kind === "bridge") continue;
      const measured = minimumRiverDistance(edge);
      expect(
        measured.distance,
        "edge " + edge.id + " (" + edge.kind + ") dips to " + measured.distance.toFixed(3) + " m from the centreline",
      ).toBeGreaterThan(waterHalfWidth);
    }
  });

  it("flags no river crossing in the diagnostics", () => {
    expect(assets.diagnostics.riverCrossingEdgeIds, "river crossing edge ids").toEqual([]);
  });

  it("matches every town bridge with one deck edge", () => {
    expect(bridges.length, "town bridge count").toBeGreaterThan(0);
    const decks = network.edges.filter((edge) => edge.kind === "bridge");
    expect(decks.length, "bridge deck edge count").toBe(bridges.length);
    for (const bridge of bridges) {
      const deck = deckEdgeFor(bridge);
      expect(deck, "deck edge for bridge " + bridge.id).toBeDefined();
      expect(deck?.accessible, "bridge deck " + (deck?.id ?? "?") + " is walkable").toBe(true);
      expect(deck?.width ?? 0, "bridge deck width").toBeGreaterThanOrEqual(4);
    }
  });

  it("puts both ends of every deck over the water", () => {
    for (const edge of network.edges.filter((candidate) => candidate.kind === "bridge")) {
      const from = nodeById.get(edge.fromNodeId);
      const to = nodeById.get(edge.toNodeId);
      expect(from, "deck " + edge.id + " from node").toBeDefined();
      expect(to, "deck " + edge.id + " to node").toBeDefined();
      if (!from || !to) continue;
      const fromDistance = riverDistance(river, { x: from.position.x, z: from.position.z });
      const toDistance = riverDistance(river, { x: to.position.x, z: to.position.z });
      expect(fromDistance, "deck " + edge.id + " from bank distance").toBeGreaterThan(waterHalfWidth);
      expect(toDistance, "deck " + edge.id + " to bank distance").toBeGreaterThan(waterHalfWidth);
      const fromSide = from.position.z - riverCenterAtX(river, from.position.x).z;
      const toSide = to.position.z - riverCenterAtX(river, to.position.x).z;
      expect(Math.sign(fromSide), "deck " + edge.id + " spans both banks").not.toBe(Math.sign(toSide));
    }
  });

  it("routes a south-to-north trip over a bridge", () => {
    const south = extremeNode(1);
    const north = extremeNode(-1);
    expect(south.position.z, "south node " + south.id).toBeGreaterThan(waterHalfWidth);
    expect(north.position.z, "north node " + north.id).toBeLessThan(-waterHalfWidth);
    const result = astar(graph, south.id, north.id);
    expect(result.ok, "route " + south.id + " -> " + north.id + " should exist").toBe(true);
    if (!result.ok) return;
    const bridgeEdgeIds = new Set(network.edges.filter((edge) => edge.kind === "bridge").map((edge) => edge.id));
    const used = result.edgeIds.filter((edgeId) => bridgeEdgeIds.has(edgeId));
    expect(used.length, "bridge edges on the cross-river route").toBeGreaterThanOrEqual(1);
    for (const edgeId of result.edgeIds) {
      if (bridgeEdgeIds.has(edgeId)) continue;
      const edge = graph.edgeById.get(edgeId);
      expect(edge, "edge " + edgeId + " used by the route").toBeDefined();
      if (!edge) continue;
      expect(
        minimumRiverDistance(edge).distance,
        "non-bridge edge " + edgeId + " used by the cross-river route stays dry",
      ).toBeGreaterThan(waterHalfWidth);
    }
  });

  it("disconnects the banks when the bridge decks are removed", () => {
    const withoutBridges: WalkNetwork = {
      ...network,
      edges: network.edges.filter((edge) => edge.kind !== "bridge"),
    };
    const dryGraph = buildWalkGraph(withoutBridges);
    expect(componentCount(dryGraph), "components without bridges").toBeGreaterThan(1);
    const south = extremeNode(1);
    const north = extremeNode(-1);
    const result = astar(dryGraph, south.id, north.id);
    expect(result.ok, "a dry route " + south.id + " -> " + north.id + " must not exist").toBe(false);
    if (result.ok) return;
    expect(result.reason, "failure reason without bridges").toBe("no-path");
  });
});
