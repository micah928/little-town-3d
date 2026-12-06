import { describe, expect, it } from "vitest";
import { generateTown } from "../../src/world/generation";
import { buildWalkNetwork } from "../../src/world/navigation/walk-network-generator";
import { buildTransportNetwork } from "../../src/world/transport/transport-network-generator";
import { buildWaterwayNetwork } from "../../src/world/waterway/waterway-generator";
import { buildPorts } from "../../src/world/ports/port-generator";
import type { TransportNetwork, TransportNode } from "../../src/world/transport/transport-types";

const town = generateTown({
  config: { seed: "little-town-001", width: 240, depth: 200, stylePreset: "northern-song-bianjing" },
});
const assets = buildTransportNetwork(town, buildWalkNetwork(town));
const network = assets.network;

/** Transport nodes reachable from a start node, used to prove a bay is not an island. */
function reachable(net: TransportNetwork, startNodeId: string): Set<string> {
  const neighbours = new Map<string, string[]>();
  for (const edge of net.edges) {
    neighbours.set(edge.fromNodeId, [...(neighbours.get(edge.fromNodeId) ?? []), edge.toNodeId]);
    neighbours.set(edge.toNodeId, [...(neighbours.get(edge.toNodeId) ?? []), edge.fromNodeId]);
  }
  const seen = new Set<string>([startNodeId]);
  const queue = [startNodeId];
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

const cartCompounds = town.buildings.filter((building) =>
  building.historical?.compound?.parts.some((part) => part.role === "stable" || part.role === "stable-yard"),
);

describe("compound cart access", () => {
  it("gives every compound with a cart space a stand outside its gate", () => {
    const stableZones = network.loadingZones.filter((zone) => zone.ownerKind === "stable");
    expect(stableZones.length).toBe(cartCompounds.length);
    expect(stableZones.length).toBeGreaterThan(0);
    const ownerIds = stableZones.map((zone) => zone.ownerId).sort();
    expect(ownerIds).toEqual(cartCompounds.map((building) => building.id).sort());
  });

  it("puts the stand on the street side of the gate, not inside the yard", () => {
    const nodesById = new Map<string, TransportNode>(network.nodes.map((node) => [node.id, node]));
    for (const zone of network.loadingZones.filter((entry) => entry.ownerKind === "stable")) {
      const building = town.buildings.find((entry) => entry.id === zone.ownerId)!;
      const node = nodesById.get(zone.nodeId);
      expect(node, zone.id).toBeDefined();
      const distance = Math.hypot(zone.position.x - building.entrance.x, zone.position.z - building.entrance.z);
      expect(distance, zone.id).toBeLessThan(12);
      expect(reachable(network, zone.nodeId).size, zone.id).toBeGreaterThan(10);
    }
  });

  it("keeps a cart stand out of the freight facilities", () => {
    const waterway = buildWaterwayNetwork(town);
    const ports = buildPorts(assets, waterway);
    const stableOwnerIds = new Set(
      network.loadingZones.filter((zone) => zone.ownerKind === "stable").map((zone) => zone.ownerId),
    );
    for (const facility of ports.facilities) {
      expect(stableOwnerIds.has(facility.ownerId), facility.id).toBe(false);
    }
    expect(assets.diagnostics.unreachableLoadingZoneIds).toEqual([]);
  });
});
