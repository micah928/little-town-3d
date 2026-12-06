import { describe, expect, it } from "vitest";
import { PedestrianSpatialGrid } from "../../src/simulation/pedestrians/pedestrian-spatial-grid";
import type { WorldPoint3 } from "../../src/world/coordinates";

function point(x: number, z: number): WorldPoint3 {
  return { x, y: 0, z };
}

const ENTRIES = Array.from({ length: 240 }, (_, index) => ({
  residentId: "res-" + String(index).padStart(4, "0"),
  position: point(((index * 37) % 160) - 80, ((index * 53) % 160) - 80),
}));

function build(): PedestrianSpatialGrid {
  const grid = new PedestrianSpatialGrid();
  for (const entry of ENTRIES) grid.insert(entry);
  return grid;
}

describe("pedestrian spatial grid", () => {
  it("returns exactly the residents inside the radius", () => {
    const grid = build();
    const probes = [point(0, 0), point(-70, 62), point(48, -12), point(79, 79)];
    for (const probe of probes) {
      for (const radius of [1.6, 6, 14]) {
        const expected = ENTRIES.filter(
          (entry) => Math.hypot(entry.position.x - probe.x, entry.position.z - probe.z) <= radius,
        )
          .map((entry) => entry.residentId)
          .sort();
        const actual = grid.neighbours(probe, radius).map((entry) => entry.residentId);
        expect(actual).toEqual(expected);
        expect(grid.countNeighbours(probe, radius)).toBe(expected.length);
      }
    }
  });

  it("excludes the walker that owns the query", () => {
    const grid = build();
    const owner = ENTRIES[7];
    const all = grid.countNeighbours(owner.position, 0.001);
    expect(all, "the owner sits in its own cell").toBeGreaterThanOrEqual(1);
    expect(grid.countNeighbours(owner.position, 0.001, owner.residentId)).toBe(all - 1);
  });

  it("visits the same set as the sorted query, without allocating a result list", () => {
    const grid = build();
    const probe = point(10, -20);
    const visited: string[] = [];
    grid.forEachNeighbour(probe, 9, (entry) => visited.push(entry.residentId));
    expect(visited.sort()).toEqual(grid.neighbours(probe, 9).map((entry) => entry.residentId).sort());
  });

  it("keeps distinct cells across the origin and clears cleanly", () => {
    const grid = new PedestrianSpatialGrid();
    grid.insert({ residentId: "a", position: point(-0.5, -0.5) });
    grid.insert({ residentId: "b", position: point(0.5, 0.5) });
    expect(grid.size).toBe(2);
    expect(grid.neighbours(point(0, 0), 1.5).map((entry) => entry.residentId)).toEqual(["a", "b"]);
    grid.clear();
    expect(grid.neighbours(point(0, 0), 1.5)).toEqual([]);
    expect(grid.size).toBe(0);
  });
});
