import { describe, expect, it } from "vitest";
import { generateTown } from "../../src/world/generation";
import type { Building } from "../../src/world/types";
import { buildWalkGraph, walkEdgesOf } from "../../src/world/navigation/walk-network";
import { buildWalkNetwork } from "../../src/world/navigation/walk-network-generator";
import { planEntrances } from "../../src/world/navigation/entrance-generator";

const town = generateTown({
  config: { seed: "little-town-001", width: 240, depth: 200, stylePreset: "northern-song-bianjing" },
});
const assets = buildWalkNetwork(town);
const graph = buildWalkGraph(assets.network);
const buildings = new Map(town.buildings.map((building) => [building.id, building] as const));
const entrancesByBuilding = new Map(assets.entrances.map((entrance) => [entrance.buildingId, entrance] as const));

function gateOffset(building: Building, point: { x: number; z: number }): number {
  return Math.hypot(point.x - building.position.x, point.z - building.position.z);
}

/** Conservative outside test: the support box always contains the rotated footprint. */
function footprintMargin(building: Building, point: { x: number; z: number }): number {
  const dx = Math.abs(point.x - building.position.x);
  const dz = Math.abs(point.z - building.position.z);
  const cos = Math.abs(Math.cos(building.rotation));
  const sin = Math.abs(Math.sin(building.rotation));
  const halfX = (building.width / 2) * cos + (building.depth / 2) * sin;
  const halfZ = (building.width / 2) * sin + (building.depth / 2) * cos;
  return Math.max(dx - halfX, dz - halfZ);
}

describe("building entrance connectors", () => {
  it("plans exactly one entrance for every building", () => {
    expect(assets.entrances.length, "entrance count").toBe(town.buildings.length);
    const buildingIds = new Set(assets.entrances.map((entrance) => entrance.buildingId));
    expect(buildingIds.size, "distinct building ids").toBe(town.buildings.length);
    const entranceIds = new Set(assets.entrances.map((entrance) => entrance.id));
    expect(entranceIds.size, "distinct entrance ids").toBe(assets.entrances.length);
    for (const building of town.buildings) {
      expect(entrancesByBuilding.has(building.id), "entrance for " + building.id).toBe(true);
    }
  });

  it("steps each gate 0.9 m beyond the stored door", () => {
    for (const entrance of assets.entrances) {
      const building = buildings.get(entrance.buildingId);
      expect(building, "building " + entrance.buildingId).toBeDefined();
      if (!building) continue;
      const facade = gateOffset(building, building.entrance);
      const gate = gateOffset(building, entrance.position);
      expect(gate - facade, "gate offset for " + entrance.buildingId).toBeCloseTo(0.9, 1);
      expect(gate, "gate beyond door for " + entrance.buildingId).toBeGreaterThan(facade);
    }
  });

  it("keeps every gate out of the footprint centre", () => {
    for (const entrance of assets.entrances) {
      const building = buildings.get(entrance.buildingId);
      expect(building, "building " + entrance.buildingId).toBeDefined();
      if (!building) continue;
      expect(
        gateOffset(building, entrance.position),
        "gate " + entrance.id + " distance from centre",
      ).toBeGreaterThan(0.6);
    }
  });

  it("keeps every gate outside the building footprint", () => {
    for (const entrance of assets.entrances) {
      const building = buildings.get(entrance.buildingId);
      expect(building, "building " + entrance.buildingId).toBeDefined();
      if (!building) continue;
      expect(
        footprintMargin(building, entrance.position),
        "gate " + entrance.id + " margin outside " + building.id,
      ).toBeGreaterThan(0.5);
    }
  });

  it("points every entrance away from its building", () => {
    for (const entrance of assets.entrances) {
      const building = buildings.get(entrance.buildingId);
      expect(building, "building " + entrance.buildingId).toBeDefined();
      if (!building) continue;
      const length = Math.hypot(entrance.direction.x, entrance.direction.z);
      expect(length, "direction length for " + entrance.id).toBeCloseTo(1, 2);
      const dot =
        entrance.direction.x * (entrance.position.x - building.position.x) +
        entrance.direction.z * (entrance.position.z - building.position.z);
      expect(dot, "direction of " + entrance.id + " faces outward").toBeGreaterThan(0);
    }
  });

  it("connects every gate to a live walk node", () => {
    for (const entrance of assets.entrances) {
      const node = graph.nodeById.get(entrance.connectedWalkNodeId);
      expect(node, "walk node for " + entrance.id).toBeDefined();
      if (!node) continue;
      expect(node.type, "walk node type for " + entrance.id).toBe("entrance");
      expect(walkEdgesOf(graph, node.id).length, "walk edges at " + node.id).toBeGreaterThan(0);
      expect(
        Math.hypot(node.position.x - entrance.position.x, node.position.z - entrance.position.z),
        "walk node " + node.id + " sits on gate " + entrance.id,
      ).toBeLessThan(0.01);
    }
  });

  it("joins every gate to the street network with an entrance connector", () => {
    for (const entrance of assets.entrances) {
      const connector = assets.network.edges.find(
        (edge) =>
          edge.kind === "entrance-connector" &&
          (edge.fromNodeId === entrance.connectedWalkNodeId || edge.toNodeId === entrance.connectedWalkNodeId),
      );
      expect(connector, "connector edge for " + entrance.id).toBeDefined();
      if (!connector) continue;
      expect(connector.accessible, "connector " + connector.id + " is walkable").toBe(true);
      expect(connector.length, "connector " + connector.id + " length").toBeGreaterThan(0);
      const otherNodeId =
        connector.fromNodeId === entrance.connectedWalkNodeId ? connector.toNodeId : connector.fromNodeId;
      expect(walkEdgesOf(graph, otherNodeId).length, "edges beyond " + otherNodeId).toBeGreaterThan(0);
    }
  });

  it("reports no unconnected building", () => {
    expect(assets.diagnostics.unconnectedBuildingIds, "unconnected buildings").toEqual([]);
    expect(assets.diagnostics.entranceCount, "diagnostic entrance count").toBe(town.buildings.length);
  });

  it("plans entrances deterministically", () => {
    const first = planEntrances(town);
    const second = planEntrances(town);
    expect(second, "second plan").toEqual(first);
    expect(first.length, "seed count").toBe(town.buildings.length);
  });
});
