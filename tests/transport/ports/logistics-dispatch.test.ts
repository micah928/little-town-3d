import { describe, expect, it } from "vitest";
import { DEFAULT_TOWN_CONFIG } from "../../../src/world/config";
import { generateTown } from "../../../src/world/generation";
import { buildWalkNetwork } from "../../../src/world/navigation/walk-network-generator";
import { buildTransportNetwork } from "../../../src/world/transport/transport-network-generator";
import { buildWaterwayNetwork } from "../../../src/world/waterway/waterway-generator";
import { buildPorts } from "../../../src/world/ports/port-generator";
import type { PortAssets } from "../../../src/world/ports/port-types";
import type { TransportAssets } from "../../../src/world/transport/transport-types";
import type { WaterwayAssets } from "../../../src/world/waterway/waterway-types";
import type { TownWorld } from "../../../src/world/types";
import { VehicleSystem } from "../../../src/simulation/vehicles/vehicle-system";
import { BoatSystem } from "../../../src/simulation/boats/boat-system";
import { LogisticsDispatcher } from "../../../src/simulation/logistics/transport-dispatcher";

const town: TownWorld = generateTown({
  config: {
    ...DEFAULT_TOWN_CONFIG,
    seed: "little-town-001",
    stylePreset: "northern-song-bianjing",
  },
});
const transport: TransportAssets = buildTransportNetwork(town, buildWalkNetwork(town));
const waterway: WaterwayAssets = buildWaterwayNetwork(town);
const ports: PortAssets = buildPorts(transport, waterway);

interface Rig {
  vehicles: VehicleSystem;
  boats: BoatSystem;
  dispatcher: LogisticsDispatcher;
}

function buildRig(): Rig {
  const vehicles = new VehicleSystem(transport);
  vehicles.createFleet();
  const boats = new BoatSystem(waterway, town);
  boats.createFleet();
  const dispatcher = new LogisticsDispatcher({ ports, boats, vehicles, seed: town.config.seed });
  return { vehicles, boats, dispatcher };
}

function run(rig: Rig, minutes: number): void {
  for (let minute = 1; minute <= minutes; minute += 1) {
    rig.vehicles.advance(1, { pedestrianCountAt: () => 0, narrowHold: () => false });
    rig.boats.advance(1, minute);
    rig.dispatcher.advance(1, minute);
  }
}

const warehouseIds = ports.facilities.filter((facility) => facility.kind === "warehouse").map((facility) => facility.id);

describe("logistics seeding", () => {
  it("opens a few river voyages on the same seed", () => {
    const { dispatcher, boats } = buildRig();
    dispatcher.seed();
    const stats = dispatcher.stats();
    expect(stats.cargoTotal).toBeGreaterThanOrEqual(3);
    expect(stats.cargoTotal).toBeLessThanOrEqual(3);
    expect(stats.shipTasks).toBe(stats.cargoTotal);
    expect(stats.cartTasks).toBe(0);
    expect(stats.cargoInTransit).toBe(stats.cargoTotal);
    expect(stats.tasksActive).toBe(stats.cargoTotal);
    for (const cargo of dispatcher.cargoList()) {
      expect(cargo.status, cargo.id).toBe("in_transit");
      expect(cargo.carriedBy, cargo.id).toBeDefined();
      const boat = boats.agents.find((agent) => agent.id === cargo.carriedBy);
      expect(boat, cargo.id).toBeDefined();
      expect(boat!.frame.preset.capacity).toBeGreaterThanOrEqual(20);
    }
  });

  it("replays the same voyages when the seed repeats", () => {
    const first = buildRig();
    first.dispatcher.seed();
    const second = buildRig();
    second.dispatcher.seed();
    const shape = (dispatcher: LogisticsDispatcher): string[] =>
      dispatcher
        .cargoList()
        .map((cargo) => [cargo.type, cargo.quantity, String(cargo.destinationLocationId)].join(":"))
        .sort();
    expect(shape(second.dispatcher)).toEqual(shape(first.dispatcher));
    expect(shape(first.dispatcher).length).toBe(3);
    expect(new Set(shape(first.dispatcher)).size).toBe(3);
  });

  it("assigns every seeded voyage to a boat that can carry it", () => {
    const { dispatcher, boats } = buildRig();
    dispatcher.seed();
    for (const task of dispatcher.taskList()) {
      expect(task.transportMode).toBe("ship");
      expect(task.status).toBe("in_transit");
      expect(task.assignedEntityId).toBeDefined();
      const boat = boats.agents.find((agent) => agent.id === task.assignedEntityId);
      expect(boat, task.id).toBeDefined();
      expect(boat!.frame.targetSlotId, task.id).not.toBeNull();
    }
  });
});

describe("logistics flow", () => {
  it("delivers cargo across the river and inland for ninety minutes", () => {
    const rig = buildRig();
    rig.dispatcher.seed();
    run(rig, 90);
    const stats = rig.dispatcher.stats();
    expect(stats.cargoTotal).toBeGreaterThan(3);
    expect(stats.cargoDelivered).toBeGreaterThan(0);
    expect(stats.tasksDelivered).toBeGreaterThan(0);
    expect(stats.tasksFailed).toBe(0);
    expect(stats.transferredUnits).toBeGreaterThan(0);
    expect(stats.averageDeliveryMinutes).toBeGreaterThan(0);
    expect(stats.shipTasks).toBeGreaterThanOrEqual(3);
    expect(stats.cartTasks).toBeGreaterThan(0);
    expect(stats.cargoStored + stats.cargoInTransit + stats.cargoDelivered).toBe(stats.cargoTotal);
    expect(stats.tasksQueued + stats.tasksActive + stats.tasksDelivered + stats.tasksFailed).toBe(stats.tasksTotal);
  });

  it("stocks the warehouses with delivered cargo", () => {
    const rig = buildRig();
    rig.dispatcher.seed();
    run(rig, 90);
    const stored = warehouseIds.map((id) => ({
      id,
      weight: rig.dispatcher.inventory(id).reduce((sum, stack) => sum + stack.weight, 0),
      stacks: rig.dispatcher.inventory(id).length,
    }));
    const total = stored.reduce((sum, entry) => sum + entry.weight, 0);
    expect(warehouseIds.length).toBeGreaterThan(0);
    expect(total, JSON.stringify(stored)).toBeGreaterThan(0);
    for (const entry of stored) {
      expect(entry.weight, entry.id).toBeGreaterThanOrEqual(0);
    }
    for (const facility of ports.facilities) {
      for (const stack of rig.dispatcher.inventory(facility.id)) {
        expect(stack.quantity, facility.id).toBeGreaterThan(0);
        expect(stack.weight, facility.id).toBeGreaterThan(0);
        expect(stack.cargoIds.length, facility.id).toBe(Math.max(stack.cargoIds.length, 1));
      }
    }
  });

  it("keeps every task attached to a live cargo record", () => {
    const rig = buildRig();
    rig.dispatcher.seed();
    run(rig, 60);
    const cargoById = new Map(rig.dispatcher.cargoList().map((cargo) => [cargo.id, cargo]));
    for (const task of rig.dispatcher.taskList()) {
      const cargo = cargoById.get(task.cargoId);
      expect(cargo, task.id).toBeDefined();
      if (task.status === "delivered") {
        expect(task.startedAt, task.id).toBeDefined();
        expect(task.finishedAt, task.id).toBeDefined();
        expect(task.finishedAt!, task.id).toBeGreaterThanOrEqual(task.startedAt!);
        expect(task.finishedAt!, task.id).toBeLessThanOrEqual(60);
        expect(["stored", "loading", "in_transit", "unloading", "delivered"], task.id).toContain(cargo!.status);
        const restingPlace = ports.facilities.find((facility) => facility.id === cargo!.lastLocationId);
        expect(restingPlace, task.id + " rests at " + String(cargo!.lastLocationId)).toBeDefined();
      }
      expect(cargo!.quantity, task.id).toBeGreaterThan(0);
    }
    const delivered = rig.dispatcher.taskList().filter((task) => task.status === "delivered");
    expect(delivered.length).toBeGreaterThan(0);
    expect(delivered.filter((task) => task.transportMode === "ship").length).toBeGreaterThan(0);
    const ids = rig.dispatcher.taskList().map((task) => task.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
