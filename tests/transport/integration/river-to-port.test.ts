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

function startRuntime(): TransportRuntime {
  return new TransportRuntime(town);
}

function run(runtime: TransportRuntime, minutes: number, startMinute = 300): void {
  for (let step = 1; step <= minutes; step += 1) {
    runtime.advance(1, startMinute + step);
  }
}

const bank = (x: number): number => (x < -12 ? -1 : 1);

describe("river to port", () => {
  it("opens voyages between opposite banks", () => {
    const runtime = startRuntime();
    const stats = runtime.logistics.stats();
    expect(stats.cargoTotal).toBe(3);
    expect(stats.shipTasks).toBe(3);
    expect(stats.cargoInTransit).toBe(3);
    const cargos = runtime.logistics.cargoList();
    expect(cargos.length).toBe(3);
    for (const cargo of cargos) {
      const boat = runtime.boats.agents.find((agent) => agent.id === cargo.carriedBy);
      expect(boat, cargo.id).toBeDefined();
      const targetSlotId = boat!.frame.targetSlotId;
      expect(targetSlotId, cargo.id).not.toBeNull();
      const slot = runtime.boats.slot(targetSlotId!);
      expect(slot, cargo.id).toBeDefined();
      expect(slot!.allowedBoatTypes, cargo.id).toContain(boat!.frame.preset.type);
      const source = runtime.ports.facilities.find((facility) => facility.id === cargo.sourceLocationId);
      expect(source, cargo.id).toBeDefined();
      expect(bank(slot!.position.x), cargo.id).not.toBe(bank(source!.position.x));
    }
  });

  it("crosses under a lowered mast and stocks the far warehouse", () => {
    const runtime = startRuntime();
    run(runtime, 120);
    const boatStats = runtime.boats.stats();
    expect(boatStats.crossings, "bridge crossings").toBeGreaterThanOrEqual(1);
    expect(boatStats.mastLowerings).toBeGreaterThanOrEqual(1);
    const logistics = runtime.logistics.stats();
    expect(logistics.cargoDelivered).toBeGreaterThan(0);
    expect(logistics.tasksDelivered).toBeGreaterThan(0);
    expect(logistics.tasksFailed).toBe(0);
    const warehouses = runtime.ports.facilities.filter((facility) => facility.kind === "warehouse");
    const stored = warehouses.reduce(
      (sum, facility) => sum + runtime.logistics.inventory(facility.id).reduce((weight, stack) => weight + stack.weight, 0),
      0,
    );
    expect(warehouses.length).toBeGreaterThan(0);
    expect(stored).toBeGreaterThan(0);
  });

  it("keeps every hull inside the waterway corridor", () => {
    const runtime = startRuntime();
    run(runtime, 90);
    const nodes = runtime.waterway.network.nodes;
    const minX = Math.min(...nodes.map((node) => node.position.x)) - 20;
    const maxX = Math.max(...nodes.map((node) => node.position.x)) + 20;
    const minZ = Math.min(...nodes.map((node) => node.position.z)) - 20;
    const maxZ = Math.max(...nodes.map((node) => node.position.z)) + 20;
    const transforms = runtime.boatTransforms();
    expect(transforms.length).toBe(12);
    for (const transform of transforms) {
      expect(Number.isFinite(transform.position.x), transform.boatId).toBe(true);
      expect(Number.isFinite(transform.position.z), transform.boatId).toBe(true);
      expect(transform.position.x, transform.boatId).toBeGreaterThanOrEqual(minX);
      expect(transform.position.x, transform.boatId).toBeLessThanOrEqual(maxX);
      expect(transform.position.z, transform.boatId).toBeGreaterThanOrEqual(minZ);
      expect(transform.position.z, transform.boatId).toBeLessThanOrEqual(maxZ);
    }
    const docked = runtime.boats.agents.filter((agent) => runtime.boats.docks.berthOf(agent.id) !== null);
    expect(docked.length).toBeGreaterThan(0);
    for (const agent of docked) {
      const berth = runtime.boats.docks.berthOf(agent.id)!;
      expect(berth.boatId).toBe(agent.id);
      expect(runtime.waterway.network.slots.some((slot) => slot.id === berth.slotId), agent.id).toBe(true);
    }
  });
});
