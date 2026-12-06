import type { BoatTransform } from "../../simulation/boats/boat-types";
import { useTransportUiStore } from "../../ui/stores/transport-ui-store";

const EMPTY_IDS: readonly string[] = [];

/**
 * instanceId -> boatId bridge. Hull and cabin carry one instance per boat, so
 * a raycast hit maps straight to the boat index written by BoatBatches.update.
 */
export class BoatInstanceRegistry {
  private boatIds: readonly string[] = EMPTY_IDS;

  get size(): number {
    return this.boatIds.length;
  }

  /** Mirror the current transform order; returns true when the mapping moved. */
  sync(transforms: readonly BoatTransform[]): boolean {
    const current = this.boatIds;
    let changed = current.length !== transforms.length;
    if (!changed) {
      for (let i = 0; i < transforms.length; i++) {
        if (current[i] !== transforms[i].boatId) {
          changed = true;
          break;
        }
      }
    }
    if (changed) this.boatIds = transforms.map((transform) => transform.boatId);
    return changed;
  }

  boatAt(boatIndex: number): string | undefined {
    if (boatIndex < 0) return undefined;
    return this.boatIds[boatIndex];
  }

  clear(): void {
    this.boatIds = EMPTY_IDS;
  }
}

/** The live registry the renderer fills and the click path reads. */
export const boatInstanceRegistry = new BoatInstanceRegistry();

/** Resolve a raycast hit on the hull or cabin and select that boat. */
export function selectBoatAt(instanceId: number): string | null {
  const boatId = boatInstanceRegistry.boatAt(instanceId);
  if (!boatId) return null;
  useTransportUiStore.getState().selectBoat(boatId);
  return boatId;
}
