import type { WorldPoint3 } from "../coordinates";

export type PortFacilityKind = "dock" | "warehouse" | "shop";

/** A place cargo can sit: a river dock, a warehouse yard or a shop front. */
export interface PortFacility {
  id: string;
  ownerId: string;
  kind: PortFacilityKind;
  label: string;
  /** Loading-zone id on the transport network (vehicles park here). */
  zoneId: string;
  nodeId: string;
  position: WorldPoint3;
  capacity: number;
  /** River docks only. */
  dockId?: string;
  slotIds: string[];
}

export interface PortDiagnostics {
  facilityCount: number;
  dockCount: number;
  warehouseCount: number;
  shopCount: number;
  docksWithoutSlots: string[];
  duplicateOwnerIds: string[];
}

export interface PortAssets {
  version: string;
  facilities: PortFacility[];
  diagnostics: PortDiagnostics;
}
