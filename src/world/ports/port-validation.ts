import type { TransportAssets } from "../transport/transport-types";
import type { WaterwayAssets } from "../waterway/waterway-types";
import type { PortAssets } from "./port-types";

export interface PortValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

/** Ports must line up with both the road zones and the river berths. */
export function validatePorts(ports: PortAssets, transport: TransportAssets, waterway: WaterwayAssets): PortValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const zoneIds = new Set(transport.network.loadingZones.map((zone) => zone.id));
  const slotIds = new Set(waterway.network.slots.map((slot) => slot.id));
  const facilityIds = new Set<string>();
  for (const facility of ports.facilities) {
    if (facilityIds.has(facility.id)) errors.push("duplicate facility " + facility.id);
    facilityIds.add(facility.id);
    if (!zoneIds.has(facility.zoneId)) errors.push("facility " + facility.id + " has no loading zone");
    if (!Number.isFinite(facility.position.x) || !Number.isFinite(facility.position.z)) {
      errors.push("facility " + facility.id + " has a non-finite position");
    }
    if (facility.capacity <= 0) errors.push("facility " + facility.id + " has no capacity");
    for (const slotId of facility.slotIds) {
      if (!slotIds.has(slotId)) errors.push("facility " + facility.id + " references unknown slot " + slotId);
    }
    if (facility.kind === "dock" && facility.slotIds.length === 0) warnings.push("dock " + facility.id + " has no berth");
  }
  return { valid: errors.length === 0, errors, warnings };
}
