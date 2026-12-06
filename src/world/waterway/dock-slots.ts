import type { WorldPoint3 } from "../coordinates";
import type { DockingSlot, WaterwayNetwork } from "./waterway-types";

/** Slots on one dock, ordered by id so assignment stays deterministic. */
export function slotsForDock(network: WaterwayNetwork, dockId: string): DockingSlot[] {
  return network.slots.filter((slot) => slot.dockId === dockId).sort((a, b) => a.id.localeCompare(b.id));
}

export function slotForBoat(network: WaterwayNetwork, dockId: string, boatType: string): DockingSlot | null {
  const slots = slotsForDock(network, dockId);
  return slots.find((slot) => slot.allowedBoatTypes.includes(boatType)) ?? null;
}

export function slotById(network: WaterwayNetwork, slotId: string): DockingSlot | null {
  return network.slots.find((slot) => slot.id === slotId) ?? null;
}

/** A boat is docked when its stern is within this distance of the slot. */
export const DOCK_ARRIVAL_RADIUS = 1.6;

export function slotDistance(position: WorldPoint3, slot: DockingSlot): number {
  return Math.hypot(position.x - slot.position.x, position.z - slot.position.z);
}
