import type { TransportAssets } from "../transport/transport-types";
import type { WaterwayAssets } from "../waterway/waterway-types";
import type { PortAssets, PortDiagnostics, PortFacility, PortFacilityKind } from "./port-types";

const CAPACITY: Record<PortFacilityKind, number> = { dock: 240, warehouse: 600, shop: 40 };

/**
 * Ports are a projection of the transport loading zones plus the river berths:
 * every dock, warehouse yard and shop front gets one facility so the logistics
 * layer can talk about places instead of network nodes.
 */
export function buildPorts(transport: TransportAssets, waterway: WaterwayAssets): PortAssets {
  const facilities: PortFacility[] = [];
  const seen = new Set<string>();
  const duplicates: string[] = [];
  for (const zone of transport.network.loadingZones) {
    // A stable yard is a cart stand, not a freight facility: no berth, no storage.
    if (zone.ownerKind === "stable") continue;
    if (seen.has(zone.ownerId)) duplicates.push(zone.ownerId);
    seen.add(zone.ownerId);
    const kind = zone.ownerKind as PortFacilityKind;
    const slots = kind === "dock" ? waterway.network.slots.filter((slot) => slot.dockId === zone.ownerId) : [];
    const facility: PortFacility = {
      id: "port-" + zone.ownerId,
      ownerId: zone.ownerId,
      kind,
      label: zone.label,
      zoneId: zone.id,
      nodeId: zone.nodeId,
      position: { ...zone.position },
      capacity: CAPACITY[kind],
      slotIds: slots.map((slot) => slot.id),
    };
    if (kind === "dock") facility.dockId = zone.ownerId;
    facilities.push(facility);
  }
  facilities.sort((a, b) => a.id.localeCompare(b.id));
  const diagnostics: PortDiagnostics = {
    facilityCount: facilities.length,
    dockCount: facilities.filter((f) => f.kind === "dock").length,
    warehouseCount: facilities.filter((f) => f.kind === "warehouse").length,
    shopCount: facilities.filter((f) => f.kind === "shop").length,
    docksWithoutSlots: facilities.filter((f) => f.kind === "dock" && f.slotIds.length === 0).map((f) => f.id),
    duplicateOwnerIds: duplicates,
  };
  return {
    version: transport.network.version + ":ports:" + facilities.length,
    facilities,
    diagnostics,
  };
}

export function facilityById(ports: PortAssets, facilityId: string): PortFacility | null {
  return ports.facilities.find((facility) => facility.id === facilityId || facility.ownerId === facilityId) ?? null;
}

export function facilitiesOfKind(ports: PortAssets, kind: PortFacilityKind): PortFacility[] {
  return ports.facilities.filter((facility) => facility.kind === kind);
}
