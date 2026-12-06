import type { PortFacility, PortFacilityKind } from "../../world/ports/port-types";

/** Buffer ceiling for the cargo layer; the sim can hold more weight than we draw. */
export const MAX_CARGO_CRATES = 400;

/** One facility never shows more than six crates, however many cargo types sit in it. */
const MAX_CRATES_PER_FACILITY = 6;

/** Crate footprint in metres before the load factor is applied, per facility kind. */
const CRATE_FOOTPRINT: Record<PortFacilityKind, number> = {
  dock: 0.8,
  warehouse: 0.92,
  shop: 0.58,
};

/** Crate height as a share of its footprint. */
const CRATE_HEIGHT_RATIO = 0.66;

/** Clearance left between two crates of the same stack, metres. */
const LAYER_GAP = 0.03;

/** Local X offsets per layer, bottom first: a 3-2-1 pyramid. */
const LAYER_OFFSETS: readonly (readonly number[])[] = [
  [-1, 0, 1],
  [-0.5, 0.5],
  [0],
];

/** One crate as a placement; the renderer turns this into an instance matrix. */
export interface CargoCrate {
  facilityId: string;
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  yaw: number;
}

/** The static half of a facility: where it stands and how big its crates are. */
export interface CargoFacilitySlot {
  id: string;
  capacity: number;
  x: number;
  y: number;
  z: number;
  footprint: number;
  yaw: number;
}

/** The changing half, taken from `engine.transportSummary().ports`. */
export interface CargoLoadRow {
  stackCount: number;
  storedWeight: number;
}

/** FNV-1a: stable per-facility jitter, so stacks never line up in a grid. */
function hash(text: string): number {
  let value = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 16777619);
  }
  return Math.abs(value);
}

/** Precompute the per-facility constants once per simulation, not once per rebuild. */
export function cargoFacilitySlots(facilities: readonly PortFacility[]): CargoFacilitySlot[] {
  return facilities.map((facility) => ({
    id: facility.id,
    capacity: Math.max(1, facility.capacity),
    x: facility.position.x,
    y: facility.position.y,
    z: facility.position.z,
    footprint: CRATE_FOOTPRINT[facility.kind],
    yaw: (hash(facility.id) % 628) / 100,
  }));
}

/**
 * Turn the port summary into crate placements. Crate count follows `stackCount`
 * (one crate per cargo stack, clamped to 1-6), crate size follows the share of
 * the facility's capacity that `storedWeight` fills. Empty facilities draw
 * nothing. The whole layout stops at {@link MAX_CARGO_CRATES} instances.
 */
export function layoutCargoCrates(
  slots: readonly CargoFacilitySlot[],
  loads: ReadonlyMap<string, CargoLoadRow>
): CargoCrate[] {
  const crates: CargoCrate[] = [];
  for (const slot of slots) {
    if (crates.length >= MAX_CARGO_CRATES) break;
    const load = loads.get(slot.id);
    if (!load || load.stackCount <= 0 || load.storedWeight <= 0) continue;

    const count = Math.min(Math.max(Math.round(load.stackCount), 1), MAX_CRATES_PER_FACILITY);
    const fill = Math.min(load.storedWeight / slot.capacity, 1);
    const size = slot.footprint * (0.74 + 0.5 * fill);
    const height = size * CRATE_HEIGHT_RATIO;
    const spacing = size * 1.04;
    const cos = Math.cos(slot.yaw);
    const sin = Math.sin(slot.yaw);

    let placed = 0;
    for (let layer = 0; layer < LAYER_OFFSETS.length && placed < count; layer += 1) {
      const offsets = LAYER_OFFSETS[layer];
      const room = Math.min(offsets.length, count - placed);
      for (let index = 0; index < room; index += 1) {
        if (crates.length >= MAX_CARGO_CRATES) break;
        const local = offsets[index] * spacing;
        const jitter = ((hash(slot.id + ":" + placed) % 9) - 4) / 100;
        crates.push({
          facilityId: slot.id,
          x: slot.x + local * cos,
          y: slot.y + height / 2 + layer * (height + LAYER_GAP),
          z: slot.z - local * sin,
          width: size,
          height,
          depth: size * 0.92,
          yaw: slot.yaw + jitter,
        });
        placed += 1;
      }
    }
  }
  return crates;
}
