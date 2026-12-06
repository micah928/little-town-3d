import { describe, expect, it } from "vitest";
import { DEFAULT_TOWN_CONFIG } from "../../../src/world/config";
import { generateTown } from "../../../src/world/generation";
import type { TownWorld } from "../../../src/world/types";
import { TransportRuntime } from "../../../src/simulation/transport-runtime";

const town: TownWorld = generateTown({
  config: {
    ...DEFAULT_TOWN_CONFIG,
    seed: "little-town-001",
    stylePreset: "northern-song-bianjing",
  },
});

function run(runtime: TransportRuntime, minutes: number, startMinute = 300): void {
  for (let step = 1; step <= minutes; step += 1) {
    runtime.advance(1, startMinute + step);
  }
}

describe("port to cart", () => {
  it("hands river cargo to carts within the first hour", () => {
    const runtime = new TransportRuntime(town);
    run(runtime, 60);
    const stats = runtime.logistics.stats();
    expect(stats.cartTasks).toBeGreaterThan(0);
    const cartTasks = runtime.logistics.taskList().filter((task) => task.transportMode !== "ship");
    const crewed = cartTasks.filter((task) => task.assignedEntityId !== undefined);
    expect(crewed.length, "cart tasks with a vehicle").toBeGreaterThan(0);
    for (const task of crewed) {
      const cart = runtime.vehicles.agents.find((agent) => agent.id === task.assignedEntityId);
      expect(cart, task.id).toBeDefined();
      expect(cart!.frame.entity.type, task.id).not.toBe("sedan_chair");
      expect(cart!.frame.entity.capacity, task.id).toBeGreaterThan(0);
    }
  });

  it("delivers cart loads into shops and warehouses", () => {
    const runtime = new TransportRuntime(town);
    run(runtime, 120);
    const stats = runtime.logistics.stats();
    expect(stats.tasksDelivered).toBeGreaterThan(0);
    expect(stats.cartTasks).toBeGreaterThan(0);
    expect(stats.transferredUnits).toBeGreaterThan(0);
    expect(stats.averageDeliveryMinutes).toBeGreaterThan(0);
    const delivered = runtime.logistics.taskList().filter((task) => task.status === "delivered");
    expect(delivered.filter((task) => task.transportMode !== "ship").length).toBeGreaterThan(0);
    const shops = runtime.ports.facilities.filter((facility) => facility.kind === "shop");
    const shopStock = shops.reduce(
      (sum, facility) => sum + runtime.logistics.inventory(facility.id).reduce((weight, stack) => weight + stack.weight, 0),
      0,
    );
    const warehouseStock = runtime.ports.facilities
      .filter((facility) => facility.kind === "warehouse")
      .reduce((sum, facility) => sum + runtime.logistics.inventory(facility.id).reduce((weight, stack) => weight + stack.weight, 0), 0);
    expect(shopStock + warehouseStock).toBeGreaterThan(0);
    expect(Number.isFinite(shopStock)).toBe(true);
  });

  it("keeps carts on the transport network", () => {
    const runtime = new TransportRuntime(town);
    run(runtime, 90);
    const nodes = runtime.transport.network.nodes;
    const minX = Math.min(...nodes.map((node) => node.position.x)) - 15;
    const maxX = Math.max(...nodes.map((node) => node.position.x)) + 15;
    const minZ = Math.min(...nodes.map((node) => node.position.z)) - 15;
    const maxZ = Math.max(...nodes.map((node) => node.position.z)) + 15;
    const transforms = runtime.vehicleTransforms();
    expect(transforms.length).toBe(22);
    const enRoute = runtime.vehicles.agents.filter(
      (agent) => agent.frame.route !== null && agent.frame.route.points.length >= 2,
    );
    expect(enRoute.length, "carts on the road after ninety minutes").toBeGreaterThan(0);
    for (const agent of enRoute) {
      const route = agent.frame.route!;
      const { x, z } = agent.frame.entity.position;
      expect(Number.isFinite(x), agent.id).toBe(true);
      expect(Number.isFinite(z), agent.id).toBe(true);
      expect(x, agent.id).toBeGreaterThanOrEqual(minX);
      expect(x, agent.id).toBeLessThanOrEqual(maxX);
      expect(z, agent.id).toBeGreaterThanOrEqual(minZ);
      expect(z, agent.id).toBeLessThanOrEqual(maxZ);
      expect(agent.frame.travelledDistance, agent.id).toBeLessThanOrEqual(route.totalDistance + 1e-6);
      expect(route.points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.z)), agent.id).toBe(true);
    }
    for (const transform of transforms) {
      expect(Number.isFinite(transform.rotation), transform.vehicleId).toBe(true);
      expect(Number.isFinite(transform.wheelAngle), transform.vehicleId).toBe(true);
    }
    const summary = runtime.summary();
    expect(summary.vehicles.total).toBe(22);
    expect(summary.vehicles.moving + summary.vehicles.idle + summary.vehicles.waiting + summary.vehicles.loading + summary.vehicles.blocked).toBe(22);
  });
});
