import { describe, expect, it } from "vitest";
import { generateTown } from "../../src/world/generation";
import { buildWalkNetwork } from "../../src/world/navigation/walk-network-generator";
import { buildTransportGraph } from "../../src/world/transport/transport-network";
import { buildTransportNetwork } from "../../src/world/transport/transport-network-generator";
import { VEHICLE_LENGTH, VEHICLE_WIDTH } from "../../src/world/transport/transport-types";
import { VehiclePathCache, vehicleCacheKey } from "../../src/simulation/vehicle-navigation/vehicle-path-cache";
import { buildVehicleRoute, remainingRoutePoints } from "../../src/simulation/vehicle-navigation/vehicle-route-builder";
import { validateVehicleRoute } from "../../src/simulation/vehicle-navigation/vehicle-route-validator";
import { findVehiclePath } from "../../src/simulation/vehicle-navigation/vehicle-pathfinder";

const town = generateTown({
  config: { seed: "little-town-001", width: 240, depth: 200, stylePreset: "northern-song-bianjing" },
});
const network = buildTransportNetwork(town, buildWalkNetwork(town)).network;
const graph = buildTransportGraph(network);

function zonesWithSpur(maxWidth: number): string[] {
  return network.loadingZones
    .filter((zone) => {
      const node = graph.nodeById.get(zone.nodeId);
      return node !== undefined && node.connectedEdgeIds.some((id) => graph.edgeById.get(id)?.maxVehicleWidth === maxWidth);
    })
    .map((zone) => zone.nodeId)
    .sort();
}

describe("vehicle pathfinding", () => {
  const from = graph.nearestNode({ x: 0, z: 0 }, (node) => graph.adjacencyFor("hand_cart").has(node.id))!;
  const targets = zonesWithSpur(1.2);
  const to = targets[0]!;

  it("returns a connected path with matching ids", () => {
    const result = findVehiclePath(graph, {
      type: "wheelbarrow",
      fromNodeId: from.id,
      toNodeId: to,
      width: VEHICLE_WIDTH.wheelbarrow,
      length: VEHICLE_LENGTH.wheelbarrow,
    });
    expect(result.ok, "path found").toBe(true);
    if (!result.ok) return;
    const path = result.path;
    expect(path.nodeIds[0]).toBe(from.id);
    expect(path.nodeIds[path.nodeIds.length - 1]).toBe(to);
    expect(path.edgeIds.length).toBe(path.nodeIds.length - 1);
    expect(path.points.length).toBeGreaterThanOrEqual(2);
    expect(path.distance).toBeGreaterThan(0);
    expect(path.cost).toBeGreaterThanOrEqual(path.distance);
    for (let i = 0; i < path.edgeIds.length; i += 1) {
      const edge = graph.edgeById.get(path.edgeIds[i]!);
      expect(edge, "edge " + path.edgeIds[i]).toBeDefined();
      expect([edge!.fromNodeId, edge!.toNodeId]).toContain(path.nodeIds[i]);
      expect([edge!.fromNodeId, edge!.toNodeId]).toContain(path.nodeIds[i + 1]);
    }
  });

  it("refuses a spur that is too narrow for the cart", () => {
    const result = findVehiclePath(graph, {
      type: "ox_cart",
      fromNodeId: from.id,
      toNodeId: to,
      width: VEHICLE_WIDTH.ox_cart,
      length: VEHICLE_LENGTH.ox_cart,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(["no-path", "unreachable"]).toContain(result.reason);
  });

  it("reports unknown endpoints", () => {
    const start = findVehiclePath(graph, { type: "hand_cart", fromNodeId: "ghost", toNodeId: to });
    expect(start.ok).toBe(false);
    if (!start.ok) expect(start.reason).toBe("unknown-start");
    const target = findVehiclePath(graph, { type: "hand_cart", fromNodeId: from.id, toNodeId: "ghost" });
    expect(target.ok).toBe(false);
    if (!target.ok) expect(target.reason).toBe("unknown-target");
    const same = findVehiclePath(graph, { type: "hand_cart", fromNodeId: from.id, toNodeId: from.id });
    expect(same.ok).toBe(true);
    if (same.ok) {
      expect(same.path.distance).toBe(0);
      expect(same.path.nodeIds).toEqual([from.id]);
      expect(same.path.edgeIds).toEqual([]);
      // One point, not none: the agent snaps to the last point on arrival, and an
      // empty polyline would write an undefined position into the entity.
      expect(same.path.points, "a zero-length trip keeps its node position").toHaveLength(1);
      expect(same.path.points[0]).toEqual(from.position);
    }
  });

  it("is deterministic for repeated queries", () => {
    const query = { type: "hand_cart" as const, fromNodeId: from.id, toNodeId: to, width: 1.05, length: 2.1 };
    const first = findVehiclePath(graph, query);
    const second = findVehiclePath(graph, query);
    expect(second).toEqual(first);
  });

  it("feeds a valid route and trims it as the cart rolls", () => {
    const result = findVehiclePath(graph, { type: "hand_cart", fromNodeId: from.id, toNodeId: to });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const route = buildVehicleRoute({
      vehicleId: "vh-test",
      vehicleType: "hand_cart",
      startLocationId: from.id,
      targetLocationId: to,
      startNodeId: from.id,
      targetNodeId: to,
      path: result.path,
      speed: 1,
    });
    expect(route.id).toMatch(/^vr-\d{5}$/);
    expect(route.totalDistance).toBe(result.path.distance);
    expect(route.estimatedTravelSeconds).toBeCloseTo(Math.round(result.path.distance * 10) / 10, 1);
    const validation = validateVehicleRoute(graph, route);
    expect(validation.errors, "route errors").toEqual([]);
    expect(validation.valid).toBe(true);
    const trimmed = remainingRoutePoints(route.points, result.path.distance / 2);
    expect(trimmed.length).toBeLessThanOrEqual(route.points.length);
    expect(trimmed.length).toBeGreaterThanOrEqual(1);
    expect(remainingRoutePoints(route.points, 0).length).toBe(route.points.length);
    expect(remainingRoutePoints(route.points, result.path.distance + 100).length).toBe(1);
  });

  it("rejects a tampered route", () => {
    const result = findVehiclePath(graph, { type: "hand_cart", fromNodeId: from.id, toNodeId: to });
    if (!result.ok) throw new Error("expected a path");
    const route = buildVehicleRoute({
      vehicleId: "vh-test",
      vehicleType: "hand_cart",
      startLocationId: from.id,
      targetLocationId: to,
      startNodeId: from.id,
      targetNodeId: to,
      path: result.path,
      speed: 1,
    });
    const broken = { ...route, edgeIds: route.edgeIds.slice(0, -1) };
    expect(validateVehicleRoute(graph, broken).valid).toBe(false);
    expect(validateVehicleRoute(graph, { ...route, totalDistance: route.totalDistance + 5 }).valid).toBe(false);
    expect(validateVehicleRoute(graph, { ...route, points: [route.points[0]!] }).valid).toBe(false);
  });
});

describe("vehicle path cache", () => {
  it("keys on every query dimension", () => {
    const base = { networkVersion: "v1", type: "hand_cart" as const, width: 1.05, length: 2.1, fromNodeId: "a", toNodeId: "b" };
    expect(vehicleCacheKey(base)).toBe("v1|hand_cart|1.05|2.10|a|b");
    expect(vehicleCacheKey({ ...base, width: 1.06 })).not.toBe(vehicleCacheKey(base));
    expect(vehicleCacheKey({ ...base, type: "mule_cart" })).not.toBe(vehicleCacheKey(base));
    expect(vehicleCacheKey({ ...base, fromNodeId: "a2" })).not.toBe(vehicleCacheKey(base));
  });

  it("counts requests, hits and misses", () => {
    const cache = new VehiclePathCache();
    const key = "v1|hand_cart|1.05|2.10|a|b";
    expect(cache.size).toBe(0);
    expect(cache.get(key)).toBeNull();
    cache.set(key, { nodeIds: ["a", "b"], edgeIds: ["e1"], points: [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 3 }], distance: 3, cost: 3 });
    const hit = cache.get(key);
    expect(hit).not.toBeNull();
    expect(hit!.distance).toBe(3);
    expect(cache.size).toBe(1);
    expect(cache.getStats().requests).toBe(2);
    expect(cache.getStats().hits).toBe(1);
    expect(cache.getStats().misses).toBe(1);
    expect(cache.hitRate()).toBeCloseTo(0.5, 6);
  });

  it("hands out copies so a caller cannot corrupt the cache", () => {
    const cache = new VehiclePathCache();
    cache.set("k", { nodeIds: ["a", "b"], edgeIds: ["e"], points: [], distance: 1, cost: 1 });
    const first = cache.get("k")!;
    first.nodeIds.push("z");
    first.distance = 99;
    const second = cache.get("k")!;
    expect(second.nodeIds).toEqual(["a", "b"]);
    expect(second.distance).toBe(1);
  });

  it("keeps the first entry for a key and averages compute time", () => {
    const cache = new VehiclePathCache();
    cache.set("k", { nodeIds: ["a"], edgeIds: [], points: [], distance: 1, cost: 1 });
    cache.set("k", { nodeIds: ["b"], edgeIds: [], points: [], distance: 2, cost: 2 });
    expect(cache.get("k")!.nodeIds).toEqual(["a"]);
    expect(cache.getStats().averageComputeMs).toBe(0);
    cache.recordCompute(2);
    cache.recordCompute(4);
    expect(cache.getStats().averageComputeMs).toBeCloseTo(3, 6);
    cache.clear();
    expect(cache.size).toBe(0);
    expect(cache.getStats().requests).toBe(0);
    expect(cache.hitRate()).toBe(0);
  });
});
