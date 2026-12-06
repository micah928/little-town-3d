import { describe, expect, it } from "vitest";
import { generateTown } from "../../../src/world/generation";
import { buildWalkNetwork } from "../../../src/world/navigation/walk-network-generator";
import { buildTransportNetwork } from "../../../src/world/transport/transport-network-generator";
import { buildWaterwayNetwork } from "../../../src/world/waterway/waterway-generator";
import { DOCK_ARRIVAL_RADIUS, slotById, slotDistance, slotForBoat, slotsForDock } from "../../../src/world/waterway/dock-slots";
import { buildPorts, facilitiesOfKind, facilityById } from "../../../src/world/ports/port-generator";
import { validatePorts } from "../../../src/world/ports/port-validation";

const town = generateTown({
  config: { seed: "little-town-001", width: 240, depth: 200, stylePreset: "northern-song-bianjing" },
});
const riverDockList = town.docks!;

const transport = buildTransportNetwork(town, buildWalkNetwork(town));
const waterway = buildWaterwayNetwork(town);
const ports = buildPorts(transport, waterway);
const network = waterway.network;
const docks = facilitiesOfKind(ports, "dock");

describe("dock slots", () => {
  it("lists one slot per river dock", () => {
    expect(network.slots.length).toBe(riverDockList.length);
    expect(docks.length).toBe(riverDockList.length);
    for (const dock of docks) {
      const slots = slotsForDock(network, dock.ownerId);
      expect(slots.length, dock.id).toBe(1);
      expect(dock.slotIds).toEqual(slots.map((slot) => slot.id));
      expect(slotById(network, slots[0]!.id)).toBe(slots[0]);
    }
    expect(slotById(network, "ds-missing")).toBeNull();
  });

  it("sorts dock slots deterministically", () => {
    for (const dock of docks) {
      const ids = slotsForDock(network, dock.ownerId).map((slot) => slot.id);
      expect([...ids].sort((a, b) => a.localeCompare(b))).toEqual(ids);
      expect(slotsForDock(network, "no-dock")).toEqual([]);
    }
  });

  it("assigns a hull to a permitted slot", () => {
    for (const dock of docks) {
      const slots = slotsForDock(network, dock.ownerId);
      for (const type of ["passenger", "caochuan", "combo", "fishing"]) {
        const slot = slotForBoat(network, dock.ownerId, type);
        const expected = slots.find((entry) => entry.allowedBoatTypes.includes(type)) ?? null;
        expect(slot, dock.id + "/" + type).toBe(expected);
      }
      expect(slotForBoat(network, dock.ownerId, "unknown-hull")).toBeNull();
    }
  });

  it("measures the distance to a berth", () => {
    expect(DOCK_ARRIVAL_RADIUS).toBe(1.6);
    const slot = network.slots[0]!;
    expect(slotDistance(slot.position, slot)).toBe(0);
    expect(slotDistance({ x: slot.position.x + 1.2, y: 0, z: slot.position.z }, slot)).toBeCloseTo(1.2, 6);
    expect(slotDistance({ x: slot.position.x + 3, y: 0, z: slot.position.z + 4 }, slot)).toBeCloseTo(5, 6);
  });

  it("projects port facilities onto the network", () => {
    const report = validatePorts(ports, transport, waterway);
    expect(report.errors, "port errors").toEqual([]);
    expect(report.valid).toBe(true);
    // A compound cart stand is a waiting place, not a freight facility.
    const freightZones = transport.network.loadingZones.filter((zone) => zone.ownerKind !== "stable");
    expect(ports.facilities.length).toBe(freightZones.length);
    expect(ports.version).toContain(":ports:" + ports.facilities.length);
    expect(ports.diagnostics.dockCount).toBe(docks.length);
    expect(ports.diagnostics.docksWithoutSlots).toEqual([]);
    expect(ports.diagnostics.duplicateOwnerIds).toEqual([]);
    for (const facility of ports.facilities) {
      expect(facility.id).toBe("port-" + facility.ownerId);
      expect(facilityById(ports, facility.id)).toBe(facility);
      expect(facilityById(ports, facility.ownerId)).toBe(facility);
      expect(facility.capacity).toBeGreaterThan(0);
      expect(facility.slotIds.length).toBe(facility.kind === "dock" ? 1 : 0);
    }
    expect(facilityById(ports, "port-missing")).toBeNull();
  });

  it("separates docks, warehouses and shops", () => {
    const warehouses = facilitiesOfKind(ports, "warehouse");
    const shops = facilitiesOfKind(ports, "shop");
    expect(warehouses.length).toBeGreaterThan(0);
    expect(shops.length).toBeGreaterThan(0);
    expect(warehouses.length + shops.length + docks.length).toBe(ports.facilities.length);
    for (const warehouse of warehouses) {
      expect(warehouse.capacity).toBe(600);
      expect(warehouse.dockId).toBeUndefined();
    }
    for (const shop of shops) {
      expect(shop.capacity).toBe(40);
    }
    for (const dock of docks) {
      expect(dock.capacity).toBe(240);
      expect(dock.dockId).toBe(dock.ownerId);
      const slot = slotById(network, dock.slotIds[0]!)!;
      expect(slot.dockId).toBe(dock.ownerId);
      expect(slot.nodeId).toBeTruthy();
      // A berth may slide along the quay to clear a bridge deck
      // (waterway-generator BERTH_RELOCATE_STEP 2 m x BERTH_RELOCATE_TRIES 40).
      // 22 m berths on a 26 m dock grid leave no slack, so the bridge exclusion
      // zone (~30 m) pushes a whole run rather than one slot: 9 of 23 stage-7
      // berths move 20-32 m, in two clusters, one per bridge. The berth keeps the
      // berth node's id, so the boatman still walks to his dock. What must hold is
      // that the slide stays inside the relocation budget and that no berth keeps
      // the bridge deck - the latter is asserted by the spatial audit
      // (bridge-river-seam / boat-in-dock have no errors there).
      expect(Math.abs(dock.position.x - slot.position.x)).toBeLessThanOrEqual(2 * 40);
    }
  });
});
