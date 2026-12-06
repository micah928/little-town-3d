import type { Bridge } from "../../world/types/historical";
import type { BridgeClearanceConfig } from "./bridge-clearance";

/** Where a boat is relative to a bridge along the river (negative = upstream). */
export function bridgeZoneOffset(position: { x: number; z: number }, bridge: Bridge): number {
  return position.x - bridge.center.x;
}

export function isInBridgeZone(position: { x: number; z: number }, bridge: Bridge, clearance: BridgeClearanceConfig, margin = 0): boolean {
  return Math.abs(bridgeZoneOffset(position, bridge)) <= clearance.approachDistance + margin;
}

/** True once the boat is under the arch itself. */
export function isUnderArch(position: { x: number; z: number }, bridge: Bridge, clearance: BridgeClearanceConfig): boolean {
  return Math.abs(bridgeZoneOffset(position, bridge)) <= clearance.openingWidth / 2;
}

export function isPastBridge(position: { x: number; z: number }, bridge: Bridge, clearance: BridgeClearanceConfig, direction: number): boolean {
  const offset = bridgeZoneOffset(position, bridge) * Math.sign(direction || 1);
  return offset > clearance.openingWidth / 2;
}
