import { beforeEach, describe, expect, it } from "vitest";
import { generateTown } from "../../src/world/generation";
import { buildWalkGraph } from "../../src/world/navigation/walk-network";
import { buildWalkNetwork } from "../../src/world/navigation/walk-network-generator";
import { astar } from "../../src/simulation/navigation/astar";
import {
  buildNavigationPath,
  remainingPoints,
  resetRouteSequence,
  travelSeconds,
} from "../../src/simulation/navigation/route-builder";
import type { PathSuccess } from "../../src/simulation/navigation/pathfinding-types";
import type { NavigationPath } from "../../src/simulation/navigation/pathfinding-types";

const town = generateTown({
  config: { seed: "little-town-001", width: 240, depth: 200, stylePreset: "northern-song-bianjing" },
});
const assets = buildWalkNetwork(town);
const graph = buildWalkGraph(assets.network);
const startNodeId = assets.entrances[0].connectedWalkNodeId;
const endNodeId = assets.entrances[assets.entrances.length - 1].connectedWalkNodeId;
const route = astar(graph, startNodeId, endNodeId);
if (!route.ok) throw new Error("fixture route must exist");
const result: PathSuccess = route;

function build(speed = 1.2, residentId = "res-0001"): NavigationPath {
  return buildNavigationPath(result, {
    residentId,
    startLocationId: "loc-home",
    targetLocationId: "loc-market",
    speed,
  });
}

function polylineLength(points: { x: number; y: number; z: number }[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    total += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }
  return total;
}

describe("navigation route builder", () => {
  beforeEach(() => {
    resetRouteSequence();
  });

  it("issues unique increasing path ids", () => {
    const first = build();
    const second = build();
    const third = build();
    expect(first.id, "first id").toBe("path-00001");
    expect(second.id, "second id").toBe("path-00002");
    expect(third.id, "third id").toBe("path-00003");
    const sequence = [first.id, second.id, third.id].map((id) => Number(id.slice("path-".length)));
    expect(new Set(first.id ? [first.id, second.id, third.id] : []).size, "unique ids").toBe(3);
    expect(sequence[1], "ids increase").toBeGreaterThan(sequence[0]);
    expect(sequence[2], "ids keep increasing").toBeGreaterThan(sequence[1]);
  });

  it("restarts the sequence after a reset", () => {
    build();
    resetRouteSequence();
    expect(build().id, "id after reset").toBe("path-00001");
  });

  it("copies the route arrays and points", () => {
    const path = build();
    const snapshot = JSON.stringify(result);
    path.nodeIds.push("injected");
    path.edgeIds.length = 0;
    path.points[0].x = 999;
    path.points.push({ x: 1, y: 1, z: 1 });
    expect(JSON.stringify(result), "source route untouched").toBe(snapshot);
  });

  it("keeps totalDistance aligned with the point polyline", () => {
    const path = build();
    expect(path.totalDistance, "total distance").toBeGreaterThan(0);
    expect(
      Math.abs(polylineLength(path.points) - path.totalDistance),
      "polyline " + polylineLength(path.points) + " vs total " + path.totalDistance,
    ).toBeLessThan(0.1);
    expect(path.points.length, "point count").toBeGreaterThanOrEqual(2);
    expect(path.nodeIds[0], "start node").toBe(startNodeId);
    expect(path.nodeIds[path.nodeIds.length - 1], "end node").toBe(endNodeId);
  });

  it("derives the travel time from distance and speed", () => {
    const path = build(1.6);
    expect(path.estimatedTravelSeconds, "travel seconds").toBeCloseTo(path.totalDistance / 1.6, 9);
    expect(travelSeconds(100, 2), "100 m at 2 m/s").toBe(50);
    expect(travelSeconds(10, 4), "10 m at 4 m/s").toBe(2.5);
    expect(travelSeconds(5, 0), "zero speed").toBe(Number.POSITIVE_INFINITY);
    expect(travelSeconds(5, -1), "negative speed").toBe(Number.POSITIVE_INFINITY);
  });

  it("returns the whole route when nothing has been walked", () => {
    const path = build();
    const remaining = remainingPoints(path, 0);
    expect(remaining.length, "point count at start").toBe(path.points.length);
    expect(
      Math.abs(polylineLength(remaining) - path.totalDistance),
      "remaining length at start",
    ).toBeLessThan(0.1);
    expect(remaining[0], "first remaining point").toEqual(path.points[0]);
    expect(remaining[remaining.length - 1], "last remaining point").toEqual(
      path.points[path.points.length - 1],
    );
  });

  it("shrinks the remaining route monotonically", () => {
    const path = build();
    const fractions = [0, 0.25, 0.5, 0.75, 1];
    const lengths = fractions.map((fraction) => polylineLength(remainingPoints(path, path.totalDistance * fraction)));
    for (let i = 0; i < lengths.length; i += 1) {
      expect(Number.isFinite(lengths[i]), "finite length at fraction " + fractions[i]).toBe(true);
      if (i > 0) {
        expect(lengths[i], "length at fraction " + fractions[i] + " must not grow").toBeLessThanOrEqual(
          lengths[i - 1] + 1e-9,
        );
      }
    }
    expect(lengths[0], "full length").toBeGreaterThan(0);
    expect(lengths[lengths.length - 1], "length at arrival").toBeLessThan(0.01);
  });

  it("keeps the remaining distance equal to the unwalked part", () => {
    const path = build();
    for (const fraction of [0.25, 0.5, 0.75]) {
      const travelled = path.totalDistance * fraction;
      const remaining = remainingPoints(path, travelled);
      expect(
        Math.abs(polylineLength(remaining) - (path.totalDistance - travelled)),
        "remaining at fraction " + fraction,
      ).toBeLessThan(0.05);
    }
  });

  it("clamps the remaining route to the final point past the end", () => {
    const path = build();
    const remaining = remainingPoints(path, path.totalDistance + 10);
    expect(remaining.length, "point count past the end").toBe(1);
    expect(remaining[0], "final point").toEqual(path.points[path.points.length - 1]);
  });
});
