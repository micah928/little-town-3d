import * as THREE from "three";
import type { DockingSlot } from "../../world/waterway/waterway-types";

/** Berth marks are a debug layer; past a few hundred slots the picture is unreadable. */
export const MAX_DOCK_SLOT_MARKS = 256;

/** A berth is drawn this long along its heading; docking slots carry no length. */
const BERTH_LENGTH = 9;

/** Minimum across-berth width, so a narrow slot still reads as a rectangle. */
const MIN_BERTH_WIDTH = 1.6;

/** Lines float just above the water, the patch a hair lower so they never z-fight. */
const LINE_LIFT = 0.09;
const PATCH_LIFT = 0.07;

/** Berth marks for every docking slot: an outline in lines plus a translucent patch. */
export interface DockSlotMarkGeometry {
  outline: THREE.BufferGeometry;
  patch: THREE.BufferGeometry;
  count: number;
}

function geometryFrom(positions: number[]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  return geometry;
}

/**
 * One rectangle per berth, laid along `slot.heading` (0 = +Z), plus a heading
 * tick from the centre toward the bow. Built once per waterway network.
 */
export function buildDockSlotMarkers(slots: readonly DockingSlot[]): DockSlotMarkGeometry {
  const outline: number[] = [];
  const patch: number[] = [];
  const count = Math.min(slots.length, MAX_DOCK_SLOT_MARKS);

  for (let index = 0; index < count; index += 1) {
    const slot = slots[index];
    const halfWidth = Math.max(slot.width, MIN_BERTH_WIDTH) / 2;
    const halfLength = BERTH_LENGTH / 2;
    const cos = Math.cos(slot.heading);
    const sin = Math.sin(slot.heading);

    const at = (localX: number, localZ: number, lift: number): [number, number, number] => [
      slot.position.x + localX * cos + localZ * sin,
      slot.position.y + lift,
      slot.position.z - localX * sin + localZ * cos,
    ];

    const sternLeft = at(-halfWidth, -halfLength, LINE_LIFT);
    const sternRight = at(halfWidth, -halfLength, LINE_LIFT);
    const bowRight = at(halfWidth, halfLength, LINE_LIFT);
    const bowLeft = at(-halfWidth, halfLength, LINE_LIFT);
    outline.push(
      ...sternLeft, ...sternRight,
      ...sternRight, ...bowRight,
      ...bowRight, ...bowLeft,
      ...bowLeft, ...sternLeft,
      ...at(0, 0, LINE_LIFT), ...at(0, halfLength * 0.55, LINE_LIFT)
    );

    const patchSternLeft = at(-halfWidth, -halfLength, PATCH_LIFT);
    const patchSternRight = at(halfWidth, -halfLength, PATCH_LIFT);
    const patchBowRight = at(halfWidth, halfLength, PATCH_LIFT);
    const patchBowLeft = at(-halfWidth, halfLength, PATCH_LIFT);
    patch.push(
      ...patchSternLeft, ...patchSternRight, ...patchBowRight,
      ...patchSternLeft, ...patchBowRight, ...patchBowLeft
    );
  }

  return { outline: geometryFrom(outline), patch: geometryFrom(patch), count };
}
