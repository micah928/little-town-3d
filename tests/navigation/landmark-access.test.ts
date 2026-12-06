import { describe, expect, it } from "vitest";
import { generateTown } from "../../src/world/generation";
import { buildWalkNetwork } from "../../src/world/navigation/walk-network-generator";
import type { Building } from "../../src/world/types";
import type { WalkNetwork } from "../../src/world/navigation/navigation-types";

const town = generateTown({
  config: { seed: "little-town-001", width: 240, depth: 200, stylePreset: "northern-song-bianjing" },
});
const assets = buildWalkNetwork(town);
const network = assets.network;
const nodeIds = new Set(network.nodes.map((node) => node.id));

/** Nodes a resident can reach on foot from the public street network. */
function reachableFromStreet(net: WalkNetwork): Set<string> {
  const neighbours = new Map<string, string[]>();
  for (const edge of net.edges) {
    neighbours.set(edge.fromNodeId, [...(neighbours.get(edge.fromNodeId) ?? []), edge.toNodeId]);
    neighbours.set(edge.toNodeId, [...(neighbours.get(edge.toNodeId) ?? []), edge.fromNodeId]);
  }
  const seen = new Set<string>();
  const queue = net.nodes.filter((node) => node.type === "intersection" || node.type === "street").map((node) => node.id);
  for (const id of queue) seen.add(id);
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of neighbours.get(current) ?? []) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return seen;
}

const reachable = reachableFromStreet(network);

function toWorld(building: Building, point: { x: number; z: number }): { x: number; z: number } {
  const cos = Math.cos(building.rotation);
  const sin = Math.sin(building.rotation);
  return {
    x: building.position.x + point.x * cos + point.z * sin,
    z: building.position.z - point.x * sin + point.z * cos,
  };
}

const KEY_ROOMS: Record<string, string[]> = {
  yamen: ["main-hall", "office", "waiting-hall"],
  temple: ["main-hall", "sutra-hall", "monk-cell"],
  school: ["lecture-hall", "classroom", "study", "library"],
  "courtyard-mansion": ["main-hall"],
};

describe("landmark access", () => {
  it("reaches every building entrance from the street", () => {
    expect(assets.entrances.length).toBeGreaterThan(town.buildings.length - 6);
    for (const entrance of assets.entrances) {
      expect(nodeIds.has(entrance.connectedWalkNodeId), entrance.id).toBe(true);
      expect(reachable.has(entrance.connectedWalkNodeId), entrance.id + " " + entrance.buildingId).toBe(true);
    }
  });

  it("keeps every yard, quay and bridge deck in that same component", () => {
    const courtyard = network.nodes.filter((node) => node.type === "courtyard");
    const docks = network.nodes.filter((node) => node.type === "dock");
    const decks = network.nodes.filter((node) => node.type === "bridge");
    expect(courtyard.length).toBe(6);
    expect(docks.length).toBe(15);
    expect(decks.length).toBeGreaterThan(0);
    for (const node of [...courtyard, ...docks, ...decks]) {
      expect(reachable.has(node.id), node.id + " " + node.type).toBe(true);
    }
  });

  it("walks from the street to the door of every landmark room", () => {
    const compounds = town.buildings.filter((building) => building.historical?.compound);
    expect(compounds.length).toBe(6);
    for (const building of compounds) {
      const compound = building.historical!.compound!;
      const wanted = KEY_ROOMS[building.historical!.archetype] ?? [];
      expect(wanted.length, building.id).toBeGreaterThan(0);
      for (const role of wanted) {
        const door = compound.entrances.find((entrance) => entrance.role === "hall-door" && entrance.partRole === role);
        expect(door, building.id + " " + role).toBeDefined();
        const point = toWorld(building, door!);
        const nearest = network.nodes
          .filter((node) => reachable.has(node.id))
          .map((node) => ({ id: node.id, distance: Math.hypot(node.position.x - point.x, node.position.z - point.z) }))
          .sort((a, b) => a.distance - b.distance)[0];
        expect(nearest, building.id + " " + role).toBeDefined();
        expect(nearest!.distance, building.id + " " + role).toBeLessThan(1.2);
      }
    }
  });
});
