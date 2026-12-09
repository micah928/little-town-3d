import type { BridgeheadStatus } from "../../simulation/bridgehead-physics/bridgehead-simulation";

export interface BridgeheadStandHandle {
  status(): BridgeheadStatus | null;
  paused(): boolean;
  togglePause(): void;
  resetCargo(): void;
  resetAll(): void;
  toggleWind(): boolean;
  windOn(): boolean;
  setCurrent(dirX: number, dirZ: number, speed: number): void;
  setSpeed(scale: number): void;
  setDebug(visible: boolean): void;
  debugVisible(): boolean;
}

let handle: BridgeheadStandHandle | null = null;

export function setBridgeheadStandHandle(next: BridgeheadStandHandle | null): void {
  handle = next;
}

export function getBridgeheadStandHandle(): BridgeheadStandHandle | null {
  return handle;
}