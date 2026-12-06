import { describe, expect, it } from "vitest";
import { generateTown } from "../../src/world/generation";
import { riverDistance } from "../../src/world/river/river-geometry";
import { RIVER_SETBACK } from "../../src/world/riverfront/frontage-generator";
import { buildWalkNetwork } from "../../src/world/navigation/walk-network-generator";
import { buildTransportNetwork } from "../../src/world/transport/transport-network-generator";
import { buildWaterwayNetwork } from "../../src/world/waterway/waterway-generator";
import type { Building } from "../../src/world/types";

const town = generateTown({
  config: { seed: "little-town-001", width: 240, depth: 200, stylePreset: "northern-song-bianjing" },
});
const river = town.river!;
const row = town.buildings.filter((building) => building.historical?.riverfront === true);
buildTransportNetwork(town, buildWalkNetwork(town));
const waterway = buildWaterwayNetwork(town);

/** Footprint corners in world space. */
function corners(building: Building): Array<{ x: number; z: number }> {
  const cos = Math.cos(building.rotation);
  const sin = Math.sin(building.rotation);
  const hw = building.width / 2;
  const hd = building.depth / 2;
  return [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ].map(([x, z]) => ({
    x: building.position.x + x * cos + z * sin,
    z: building.position.z - x * sin + z * cos,
  }));
}

/** Distance from a world point to a rectangle, measured in the building frame. */
function distanceToFootprint(building: Building, point: { x: number; z: number }): number {
  const cos = Math.cos(building.rotation);
  const sin = Math.sin(building.rotation);
  const dx = point.x - building.position.x;
  const dz = point.z - building.position.z;
  const localX = dx * cos - dz * sin;
  const localZ = dx * sin + dz * cos;
  const outsideX = Math.max(Math.abs(localX) - building.width / 2, 0);
  const outsideZ = Math.max(Math.abs(localZ) - building.depth / 2, 0);
  return Math.hypot(outsideX, outsideZ);
}

const waterfront = river.width / 2;

describe("river clearance", () => {
  it("keeps the whole row on the land side of the water", () => {
    expect(row.length).toBe(13);
    for (const building of row) {
      for (const corner of corners(building)) {
        const land = riverDistance(river, corner) - waterfront;
        expect(land, building.id).toBeGreaterThanOrEqual(RIVER_SETBACK);
      }
    }
  });

  it("gives every berth a free approach", () => {
    expect(waterway.diagnostics.slotsOutsideWaterIds).toEqual([]);
    expect(waterway.diagnostics.isolatedNodeIds).toEqual([]);
    const nodeIds = new Set(waterway.network.nodes.map((node) => node.id));
    expect(waterway.network.slots.length).toBe(15);
    for (const slot of waterway.network.slots) {
      expect(nodeIds.has(slot.nodeId), slot.id).toBe(true);
      for (const building of town.buildings) {
        expect(distanceToFootprint(building, slot.position), slot.id + " vs " + building.id).toBeGreaterThan(0.3);
      }
    }
  });

  it("keeps the fairway off the riverfront buildings", () => {
    const fairway = waterway.network.nodes.filter((node) => node.type === "channel" || node.type === "junction");
    expect(fairway.length).toBeGreaterThan(10);
    for (const node of fairway) {
      for (const building of row) {
        expect(distanceToFootprint(building, node.position), node.id + " vs " + building.id).toBeGreaterThan(2);
      }
    }
  });
});
