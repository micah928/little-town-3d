import { describe, expect, it } from "vitest";
import type { WorldPoint3 } from "../../src/world/coordinates";
import { laneOf, nearbyCount, resolveAvoidance } from "../../src/simulation/pedestrians/pedestrian-avoidance";
import { PedestrianSpatialGrid } from "../../src/simulation/pedestrians/pedestrian-spatial-grid";

function point(x: number, y: number, z: number): WorldPoint3 {
  return { x, y, z };
}

const ORIGIN = point(0, 0, 0);

interface NeighbourSeed {
  residentId: string;
  x: number;
  z: number;
}

function buildGrid(seeds: NeighbourSeed[]): PedestrianSpatialGrid {
  const grid = new PedestrianSpatialGrid();
  for (const seed of seeds) {
    grid.insert({ residentId: seed.residentId, position: point(seed.x, 0, seed.z) });
  }
  return grid;
}

function lateralOffset(position: WorldPoint3, heading: number): { lateral: number; forward: number } {
  return {
    lateral: position.x * Math.cos(heading) - position.z * Math.sin(heading),
    forward: position.x * Math.sin(heading) + position.z * Math.cos(heading),
  };
}

const CROWD: NeighbourSeed[] = [
  { residentId: "res-0002", x: 0.1, z: 0.2 },
  { residentId: "res-0003", x: -0.2, z: 0.35 },
  { residentId: "res-0004", x: 0.15, z: 0.5 },
  { residentId: "res-0005", x: -0.1, z: 0.7 },
  { residentId: "res-0006", x: 0.05, z: 0.9 },
];

describe("pedestrian avoidance", () => {
  it("is deterministic for the same input", () => {
    const first = resolveAvoidance("res-0001", point(3, 0, 4), 0.6, buildGrid(CROWD));
    const second = resolveAvoidance("res-0001", point(3, 0, 4), 0.6, buildGrid(CROWD));
    expect(second, "second resolve").toEqual(first);
    expect(second.position.x, "x").toBeCloseTo(first.position.x, 12);
    expect(second.speedFactor, "speed factor").toBe(first.speedFactor);
  });

  it("keeps a lone walker at the lane offset", () => {
    const result = resolveAvoidance("res-0001", ORIGIN, 0, buildGrid([]));
    const offset = lateralOffset(result.position, 0);
    expect(Math.abs(offset.lateral), "lateral offset").toBeCloseTo(0.16, 9);
    expect(Math.abs(offset.lateral), "lateral offset").toBeLessThanOrEqual(0.3 + 1e-9);
    expect(result.position.y, "height").toBe(0);
    expect(result.speedFactor, "speed factor without neighbours").toBe(1);
  });

  it("pushes sideways no more than thirty centimetres in a crowd", () => {
    const result = resolveAvoidance("res-0001", ORIGIN, 0, buildGrid(CROWD));
    const offset = lateralOffset(result.position, 0);
    expect(Math.abs(offset.lateral), "lateral offset in a crowd").toBeLessThanOrEqual(0.3 + 1e-9);
    expect(Math.abs(offset.lateral), "lane offset survives the push").toBeGreaterThanOrEqual(0.16);
    expect(result.speedFactor, "crowd speed factor").toBeLessThan(1);
    expect(result.speedFactor, "crowd speed factor").toBeGreaterThanOrEqual(0.72 - 1e-9);
  });

  it("offsets perpendicular to the heading", () => {
    const heading = Math.PI / 2;
    const result = resolveAvoidance("res-0001", ORIGIN, heading, buildGrid([]));
    const offset = lateralOffset(result.position, heading);
    expect(Math.abs(offset.forward), "forward component").toBeLessThan(1e-9);
    expect(Math.abs(offset.lateral), "lateral component").toBeCloseTo(0.16, 9);
    expect(result.position.x, "x stays on the line").toBeCloseTo(0, 9);
    expect(result.position.z, "z carries the offset").toBeCloseTo(-0.16, 9);
  });

  it("gives opposite lanes to different residents", () => {
    let left = "";
    let right = "";
    for (let index = 0; index < 60; index += 1) {
      const candidate = "res-" + String(index).padStart(4, "0");
      if (laneOf(candidate) === 1 && left === "") left = candidate;
      if (laneOf(candidate) === -1 && right === "") right = candidate;
      if (left !== "" && right !== "") break;
    }
    expect(left, "lane +1 resident").not.toBe("");
    expect(right, "lane -1 resident").not.toBe("");
    const leftResult = resolveAvoidance(left, ORIGIN, 0, buildGrid([]));
    const rightResult = resolveAvoidance(right, ORIGIN, 0, buildGrid([]));
    expect(Math.abs(leftResult.position.x), "left offset magnitude").toBeCloseTo(0.16, 9);
    expect(Math.abs(rightResult.position.x), "right offset magnitude").toBeCloseTo(0.16, 9);
    expect(Math.sign(leftResult.position.x), "lanes sit on opposite sides").toBe(
      -Math.sign(rightResult.position.x),
    );
  });

  it("ignores neighbours outside the personal space", () => {
    const far = buildGrid([{ residentId: "res-0009", x: 0, z: 5 }]);
    const result = resolveAvoidance("res-0001", ORIGIN, 0, far);
    expect(result.speedFactor, "speed factor with a far neighbour").toBe(1);
    expect(Math.abs(result.position.x), "lane offset without a push").toBeCloseTo(0.16, 9);
  });

  it("indexes neighbours by radius and sorts them", () => {
    const grid = buildGrid([
      { residentId: "res-0010", x: 0, z: 0 },
      { residentId: "res-0002", x: 0, z: 1 },
      { residentId: "res-0030", x: 0, z: 50 },
    ]);
    const near = grid.neighbours(ORIGIN, 2);
    expect(near.length, "nearby count").toBe(2);
    expect(near.map((entry) => entry.residentId), "sorted ids").toEqual(["res-0002", "res-0010"]);
    expect(nearbyCount(grid, ORIGIN, 2), "nearbyCount").toBe(2);
    grid.clear();
    expect(grid.neighbours(ORIGIN, 2), "after clear").toEqual([]);
  });

  it("derives a stable side from the resident id", () => {
    for (const residentId of ["res-0001", "res-0042", "porter-7"]) {
      const first = laneOf(residentId);
      expect(first, "lane sign for " + residentId).toBe(laneOf(residentId));
      expect(Math.abs(first), "unit lane for " + residentId).toBe(1);
    }
    const signs = new Set<string>();
    for (let index = 0; index < 40; index += 1) {
      signs.add(String(laneOf("res-" + String(index).padStart(4, "0"))));
    }
    expect(signs.size, "both sides appear").toBe(2);
  });
});
