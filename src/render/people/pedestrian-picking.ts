import type { PedestrianTransform } from "../../simulation/pedestrians/pedestrian-types";
import { useSimulationStore } from "../store/useSimulationStore";

const EMPTY_IDS: readonly string[] = [];

/**
 * instanceId -> residentId bridge. Every pedestrian owns one instanced slot per
 * part (two for arms, legs and shoes), written in the order returned by
 * engine.pedestrianTransforms(), so a hit resolves to
 * floor(instanceId / instancesPerPerson).
 */
export class PedestrianInstanceRegistry {
  private residentIds: readonly string[] = EMPTY_IDS;

  get size(): number {
    return this.residentIds.length;
  }

  /** Mirror the current transform order; returns true when the mapping moved. */
  sync(transforms: readonly PedestrianTransform[]): boolean {
    const current = this.residentIds;
    let changed = current.length !== transforms.length;
    if (!changed) {
      for (let i = 0; i < transforms.length; i++) {
        if (current[i] !== transforms[i].residentId) {
          changed = true;
          break;
        }
      }
    }
    if (changed) this.residentIds = transforms.map((transform) => transform.residentId);
    return changed;
  }

  residentAt(personIndex: number): string | undefined {
    if (personIndex < 0) return undefined;
    return this.residentIds[personIndex];
  }

  clear(): void {
    this.residentIds = EMPTY_IDS;
  }
}

/** The live registry the renderer fills and the click path reads. */
export const pedestrianInstanceRegistry = new PedestrianInstanceRegistry();

/**
 * Resolve a raycast hit on any pedestrian part and select that resident.
 * Returns the resident id so callers can react without re-reading the store.
 * LOD compaction packs only near residents, so the caller passes the slot ->
 * person map; ignoring it would pick the wrong resident once anyone is packed.
 */
export function selectPedestrianAt(
  instanceId: number,
  instancesPerPerson = 1,
  personAtSlot?: (slot: number) => number
): string | null {
  const slot = Math.floor(instanceId / Math.max(1, instancesPerPerson));
  const personIndex = personAtSlot ? personAtSlot(slot) : slot;
  if (personIndex < 0) return null;
  const residentId = pedestrianInstanceRegistry.residentAt(personIndex);
  if (!residentId) return null;
  useSimulationStore.getState().selectResident(residentId);
  return residentId;
}
