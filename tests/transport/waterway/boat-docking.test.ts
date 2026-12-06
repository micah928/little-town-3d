import { describe, expect, it } from "vitest";
import { generateTown } from "../../../src/world/generation";
import { boatPreset } from "../../../src/world/boats/boat-presets";
import { buildWaterwayNetwork } from "../../../src/world/waterway/waterway-generator";
import { slotsForDock, slotForBoat } from "../../../src/world/waterway/dock-slots";
import { BoatAgent } from "../../../src/simulation/boats/boat-agent";
import {
  DOCK_ARRIVAL_RADIUS,
  DockManager,
  berthDistance,
  freeSlotFor,
  isBerthClose,
} from "../../../src/simulation/ports/dock-manager";

const town = generateTown({
  config: { seed: "little-town-001", width: 240, depth: 200, stylePreset: "northern-song-bianjing" },
});
const network = buildWaterwayNetwork(town).network;
const slots = [...network.slots].sort((a, b) => a.id.localeCompare(b.id));
const slot = slots[0]!;
const docker = boatPreset("caochuan");

describe("dock slot assignment", () => {
  it("returns the slots of one dock in id order", () => {
    const own = slotsForDock(network, slot.dockId);
    expect(own.length).toBeGreaterThan(0);
    expect(own).toContain(slot);
    const ids = own.map((entry) => entry.id);
    expect([...ids].sort((a, b) => a.localeCompare(b))).toEqual(ids);
    expect(slotsForDock(network, "no-such-dock")).toEqual([]);
  });

  it("matches a hull to a permitted slot only", () => {
    const passengerDock = slots.find((entry) => entry.allowedBoatTypes.includes("passenger"));
    const freightDock = slots.find((entry) => entry.allowedBoatTypes.includes("caochuan"));
    expect(passengerDock).toBeDefined();
    expect(freightDock).toBeDefined();
    expect(slotForBoat(network, passengerDock!.dockId, "passenger")).toBe(passengerDock);
    expect(slotForBoat(network, passengerDock!.dockId, "caochuan")).toBeNull();
    expect(slotForBoat(network, freightDock!.dockId, "caochuan")).toBe(freightDock);
    expect(slotForBoat(network, "no-such-dock", "caochuan")).toBeNull();
  });

  it("measures arrival distance against the slot", () => {
    expect(DOCK_ARRIVAL_RADIUS).toBe(1.6);
    const atSlot = { x: slot.position.x, y: 0, z: slot.position.z };
    expect(berthDistance(atSlot, slot)).toBe(0);
    expect(isBerthClose(atSlot, slot)).toBe(true);
    const near = { x: slot.position.x + 1.5, y: 0, z: slot.position.z };
    expect(isBerthClose(near, slot)).toBe(true);
    const far = { x: slot.position.x + 1.7, y: 0, z: slot.position.z };
    expect(isBerthClose(far, slot)).toBe(false);
    expect(berthDistance(far, slot)).toBeCloseTo(1.7, 6);
  });
});

describe("dock manager", () => {
  it("allows one boat per slot", () => {
    const manager = new DockManager();
    expect(manager.isFree(slot.id)).toBe(true);
    expect(manager.occupy(slot.id, "bt-1", 12)).toBe(true);
    expect(manager.isFree(slot.id)).toBe(false);
    expect(manager.occupant(slot.id)).toBe("bt-1");
    expect(manager.occupy(slot.id, "bt-2", 13)).toBe(false);
    expect(manager.occupy(slot.id, "bt-1", 14), "same boat is idempotent").toBe(true);
    expect(manager.berthOf("bt-1"), "re-occupying refreshes the timestamp").toEqual({
      slotId: slot.id,
      boatId: "bt-1",
      since: 14,
    });
    expect(manager.berthOf("bt-2")).toBeNull();
    expect(manager.occupiedCount()).toBe(1);
    expect(manager.release("bt-2")).toBeNull();
    expect(manager.release("bt-1")).toBe(slot.id);
    expect(manager.isFree(slot.id)).toBe(true);
    expect(manager.occupiedCount()).toBe(0);
    expect(manager.berthOf("bt-1")).toBeNull();
  });

  it("frees berths of boats that no longer exist", () => {
    const manager = new DockManager();
    manager.occupy(slots[0]!.id, "bt-a", 0);
    manager.occupy(slots[1]!.id, "bt-b", 0);
    expect(manager.prune(new Set(["bt-a"]))).toBe(1);
    expect(manager.occupant(slots[0]!.id)).toBe("bt-a");
    expect(manager.isFree(slots[1]!.id)).toBe(true);
    expect(manager.occupiedCount()).toBe(1);
    expect(manager.prune(new Set())).toBe(1);
    expect(manager.occupiedCount()).toBe(0);
  });

  it("keeps a dispatched berth reserved until the boat arrives", () => {
    const manager = new DockManager();
    expect(manager.reserve(slot.id, "bt-1")).toBe(true);
    expect(manager.isFree(slot.id)).toBe(false);
    expect(manager.reservedBy(slot.id)).toBe("bt-1");
    expect(manager.isAvailableFor(slot.id, "bt-2")).toBe(false);
    expect(manager.occupy(slot.id, "bt-2", 1)).toBe(false);
    expect(manager.occupy(slot.id, "bt-1", 2)).toBe(true);
    expect(manager.reservedBy(slot.id)).toBeNull();
    expect(manager.occupant(slot.id)).toBe("bt-1");
  });

  it("drops a reservation when the boat is released", () => {
    const manager = new DockManager();
    manager.reserve(slot.id, "bt-1");
    expect(manager.release("bt-1")).toBeNull();
    expect(manager.isFree(slot.id)).toBe(true);
    expect(manager.reservedBy(slot.id)).toBeNull();
  });

  it("hands out a free slot that admits the hull", () => {
    const manager = new DockManager();
    const freight = slots.find((entry) => entry.allowedBoatTypes.includes("caochuan"))!;
    expect(freeSlotFor(network.slots, freight.dockId, "caochuan", manager)).toBe(freight);
    expect(freeSlotFor(network.slots, freight.dockId, "passenger", manager)).toBeNull();
    manager.occupy(freight.id, "bt-1", 0);
    expect(freeSlotFor(network.slots, freight.dockId, "caochuan", manager)).toBeNull();
    manager.release("bt-1");
    expect(freeSlotFor(network.slots, freight.dockId, "caochuan", manager)).toBe(freight);
  });
});

describe("berthing a boat", () => {
  it("turns and slides onto the slot when it is within reach", () => {
    const agent = new BoatAgent("bt-dock", docker, null, { x: slot.position.x + 1, y: 0, z: slot.position.z }, 0);
    let attempts = 0;
    while (attempts < 20 && !agent.berth(slot.position, slot.heading, 1, slot.berth.approachDirection)) {
      const before = agent.frame.entity.position;
      const step = Math.hypot(before.x - slot.position.x, before.z - slot.position.z);
      expect(step).toBeGreaterThanOrEqual(0);
      attempts += 1;
    }
    expect(attempts, "it takes several small manoeuvres").toBeLessThan(20);
    expect(agent.state).toBe("docking");
    expect(agent.frame.entity.position).toEqual(slot.position);
    expect(agent.frame.entity.heading).toBeCloseTo(slot.heading, 9);
    expect(agent.frame.entity.currentSpeed).toBe(0);
  });

  it("nudges towards a distant slot before it can moor", () => {
    const start = { x: slot.position.x + 5, y: 0, z: slot.position.z };
    const agent = new BoatAgent("bt-far", docker, null, start, 0);
    const first = agent.berth(slot.position, slot.heading, 1, slot.berth.approachDirection);
    expect(first).toBe(false);
    const moved = agent.frame.entity.position;
    expect(berthDistance(moved, slot)).toBeLessThanOrEqual(berthDistance(start, slot));
    expect(Math.hypot(moved.x - start.x, moved.z - start.z)).toBeLessThanOrEqual(0.6 + 1e-9);
    expect(agent.state).toBe("docking");
    let attempts = 1;
    while (attempts < 40 && !agent.berth(slot.position, slot.heading, 1, slot.berth.approachDirection)) {
      attempts += 1;
    }
    expect(attempts, "it converges instead of snapping").toBeLessThan(40);
    expect(berthDistance(agent.frame.entity.position, slot)).toBeCloseTo(0, 9);
  });

  it("refuses to moor through a solid distance", () => {
    const start = { x: slot.position.x + 40, y: 0, z: slot.position.z + 40 };
    const agent = new BoatAgent("bt-blocks", docker, null, start, 0);
    let attempts = 0;
    while (attempts < 300 && !agent.berth(slot.position, slot.heading, 1, slot.berth.approachDirection)) {
      attempts += 1;
    }
    expect(attempts, "it needs many nudges").toBeGreaterThan(1);
    expect(attempts).toBeLessThan(300);
    expect(agent.berth(slot.position, slot.heading, 1, slot.berth.approachDirection)).toBe(true);
  });
});
