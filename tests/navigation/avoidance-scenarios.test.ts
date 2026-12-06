import { describe, expect, it } from "vitest";
import type { WorldPoint3 } from "../../src/world/coordinates";
import { laneOf, resolveAvoidance } from "../../src/simulation/pedestrians/pedestrian-avoidance";
import { PedestrianSpatialGrid } from "../../src/simulation/pedestrians/pedestrian-spatial-grid";

function point(x: number, z: number): WorldPoint3 {
  return { x, y: 0, z };
}

interface Walker {
  residentId: string;
  x: number;
  z: number;
  heading?: number;
}

function buildGrid(walkers: Walker[]): PedestrianSpatialGrid {
  const grid = new PedestrianSpatialGrid();
  for (const walker of walkers) {
    grid.insert({ residentId: walker.residentId, position: point(walker.x, walker.z), heading: walker.heading });
  }
  return grid;
}

function lateralOf(position: WorldPoint3, heading: number): number {
  return position.x * Math.cos(heading) - position.z * Math.sin(heading);
}

const SELF = "res-0001";

describe("avoidance scenarios from the brief", () => {
  it("lets two walkers meeting head-on pass on their own sides", () => {
    const meeting: Walker[] = [
      { residentId: SELF, x: 0, z: 0, heading: 0 },
      { residentId: "res-0002", x: 0.12, z: 0.95, heading: Math.PI },
    ];
    const grid = buildGrid(meeting);
    const first = resolveAvoidance(SELF, point(0, 0), 0, grid);
    const second = resolveAvoidance("res-0002", point(0.12, 0.95), Math.PI, grid);
    expect(Math.sign(lateralOf(first.position, 0))).toBe(Math.sign(laneOf(SELF)));
    expect(Math.sign(lateralOf(second.position, Math.PI))).toBe(Math.sign(laneOf("res-0002")));
    expect(first.speedFactor).toBeLessThan(1);
    expect(second.speedFactor).toBeLessThan(1);
  });

  it("makes a follower queue behind a slower walker instead of walking through", () => {
    const grid = buildGrid([
      { residentId: SELF, x: 0, z: 0, heading: 0 },
      { residentId: "res-0002", x: 0, z: 0.7, heading: 0 },
    ]);
    const result = resolveAvoidance(SELF, point(0, 0), 0, grid);
    expect(result.speedFactor).toBeLessThanOrEqual(0.63 + 1e-9);
    expect(result.speedFactor).toBeGreaterThan(0.2);
  });

  it("slows to a crawl at a crowded shop entrance", () => {
    const grid = buildGrid([
      { residentId: SELF, x: 0, z: 0, heading: 0 },
      { residentId: "res-0002", x: 0.1, z: 0.3, heading: 0 },
      { residentId: "res-0003", x: -0.1, z: 0.5, heading: 0 },
      { residentId: "res-0004", x: 0, z: 0.8, heading: 0 },
      { residentId: "res-0005", x: 0.2, z: 0.9, heading: 0 },
    ]);
    const result = resolveAvoidance(SELF, point(0, 0), 0, grid);
    expect(result.speedFactor).toBeLessThanOrEqual(0.3024 + 1e-9);
    expect(result.speedFactor).toBeGreaterThan(0.2);
  });

  it("keeps a walker between lanes on a crowded bridge deck", () => {
    const seeds: Walker[] = [{ residentId: SELF, x: 0, z: 0, heading: 0 }];
    for (let index = 0; index < 10; index++) {
      seeds.push({
        residentId: "res-01" + String(index).padStart(2, "0"),
        x: Math.sin(index) * 0.6,
        z: 0.4 + index * 0.05,
        heading: index % 2 === 0 ? 0 : Math.PI,
      });
    }
    const result = resolveAvoidance(SELF, point(0, 0), 0, buildGrid(seeds));
    const lateral = lateralOf(result.position, 0);
    expect(Math.abs(lateral)).toBeLessThanOrEqual(0.3 + 1e-9);
    expect(result.speedFactor).toBeGreaterThanOrEqual(0.2);
    expect(result.speedFactor).toBeLessThan(0.63);
  });

  it("never steps backwards or sideways out of the walk edge", () => {
    for (const heading of [0, Math.PI / 2, Math.PI, -Math.PI / 3]) {
      const grid = buildGrid([
        { residentId: SELF, x: 0, z: 0, heading },
        { residentId: "res-0002", x: 0.05, z: 0.05, heading: heading + Math.PI },
      ]);
      const origin = point(0, 0);
      const result = resolveAvoidance(SELF, origin, heading, grid);
      const forward = result.position.x * Math.sin(heading) + result.position.z * Math.cos(heading);
      expect(Math.abs(forward), "stays on the perpendicular").toBeLessThan(1e-9);
      const displacement = Math.hypot(result.position.x, result.position.z);
      expect(displacement).toBeLessThanOrEqual(0.3 + 1e-9);
    }
  });

  it("leaves a lone walker at full speed", () => {
    const result = resolveAvoidance(SELF, point(4, -3), 0.4, buildGrid([]));
    expect(result.speedFactor).toBe(1);
  });
});
