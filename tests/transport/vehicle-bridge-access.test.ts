import { describe, expect, it } from "vitest";
import { generateTown } from "../../src/world/generation";
import { buildWalkNetwork } from "../../src/world/navigation/walk-network-generator";
import { buildTransportGraph } from "../../src/world/transport/transport-network";
import { buildTransportNetwork } from "../../src/world/transport/transport-network-generator";
import { bridgeVehicleAccess, validateTransportNetwork } from "../../src/world/transport/transport-edge-validator";
import { restrictionsFor, vehicleFits } from "../../src/world/transport/vehicle-restrictions";
import { VEHICLE_LENGTH, VEHICLE_WIDTH, VEHICLE_TYPES } from "../../src/world/transport/transport-types";

const town = generateTown({
  config: { seed: "little-town-001", width: 240, depth: 200, stylePreset: "northern-song-bianjing" },
});
const bridges = town.bridges!;

const assets = buildTransportNetwork(town, buildWalkNetwork(town));
const network = assets.network;
const graph = buildTransportGraph(network);
const bridgeEdges = network.edges.filter((edge) => edge.kind === "bridge");
const broadBridge = bridgeEdges.reduce((a, b) => (a.width >= b.width ? a : b));
const narrowBridge = bridgeEdges.reduce((a, b) => (a.width <= b.width ? a : b));

describe("bridge vehicle access", () => {
  it("gives every bridge exactly one deck edge", () => {
    expect(bridgeEdges.length).toBe(bridges.length);
    expect(network.edges.filter((edge) => edge.bridgeId !== undefined).length).toBe(bridgeEdges.length);
    for (const bridge of bridges) {
      const deck = bridgeEdges.filter((edge) => edge.bridgeId === bridge.id);
      expect(deck.length, bridge.id).toBe(1);
      expect(deck[0]!.surface, "timber deck").toBe("wood");
      expect(deck[0]!.width).toBeGreaterThan(0);
      expect(deck[0]!.points.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("publishes the access list per bridge", () => {
    for (const bridge of bridges) {
      const access = bridgeVehicleAccess(network.edges, bridge.id);
      expect(access.length, bridge.id).toBeGreaterThan(0);
      expect(new Set(access).size).toBe(access.length);
      for (const type of access) {
        expect(VEHICLE_TYPES).toContain(type);
      }
    }
    expect(bridgeVehicleAccess(network.edges, "bridge-unknown")).toEqual([]);
  });

  it("widens the deck for the town's main bridge and narrows the east one", () => {
    expect(broadBridge.width).toBeGreaterThan(narrowBridge.width);
    expect(broadBridge.allowedVehicleTypes.length).toBeGreaterThan(narrowBridge.allowedVehicleTypes.length);
    expect(narrowBridge.allowedVehicleTypes).toEqual(["wheelbarrow", "hand_cart", "sedan_chair"]);
    for (const type of narrowBridge.allowedVehicleTypes) {
      expect(VEHICLE_WIDTH[type]).toBeLessThanOrEqual(narrowBridge.maxVehicleWidth + 1e-6);
      expect(VEHICLE_LENGTH[type]).toBeLessThanOrEqual(narrowBridge.maxVehicleLength + 1e-6);
    }
  });

  it("keeps heavy carts off the narrow deck but on the wide one", () => {
    expect(vehicleFits(narrowBridge, "camel_caravan", VEHICLE_WIDTH.camel_caravan, VEHICLE_LENGTH.camel_caravan)).toBe(false);
    expect(narrowBridge.allowedVehicleTypes).not.toContain("ox_cart");
    expect(broadBridge.allowedVehicleTypes).toContain("camel_caravan");
    expect(vehicleFits(broadBridge, "camel_caravan", VEHICLE_WIDTH.camel_caravan, VEHICLE_LENGTH.camel_caravan)).toBe(true);
  });

  it("derives the deck restriction from the deck width", () => {
    const derived = restrictionsFor({ width: narrowBridge.width, kind: "bridge" });
    expect(derived.allowedVehicleTypes).toEqual(narrowBridge.allowedVehicleTypes);
    expect(derived.maxVehicleWidth).toBe(narrowBridge.maxVehicleWidth);
    expect(derived.maxVehicleLength).toBe(narrowBridge.maxVehicleLength);
    expect(derived.maxSpeed).toBe(narrowBridge.maxSpeed);
  });

  it("does not route a wide cart through the narrow deck's adjacency", () => {
    const adjacency = graph.adjacencyFor("ox_cart");
    for (const [nodeId, arcs] of adjacency) {
      for (const arc of arcs) {
        const edge = arc.edge;
        if (edge.id === narrowBridge.id) {
          expect.fail("narrow deck " + narrowBridge.id + " must not serve ox carts from " + nodeId);
        }
      }
    }
    expect(adjacency.size).toBeGreaterThan(0);
  });

  it("counts bridge decks in the diagnostics", () => {
    expect(assets.diagnostics.bridgeEdgeCount).toBe(bridges.length);
    expect(assets.diagnostics.waterCrossingEdgeIds).toEqual([]);
    const report = validateTransportNetwork(assets, town);
    expect(report.valid).toBe(true);
    expect(report.errors).toEqual([]);
  });
});
