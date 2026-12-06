import type { VehicleFrame } from "./vehicle-types";

export const FOLLOW_GAP_BASE = 2.2;

function forward(position: { x: number; z: number }, heading: number, distance: number): { x: number; z: number } {
  return { x: position.x + Math.sin(heading) * distance, z: position.z + Math.cos(heading) * distance };
}

/**
 * Distance to the closest vehicle ahead in the same lane. A rough lateral test
 * keeps oncoming traffic from counting as the leader.
 */
export function gapAheadOf(subject: VehicleFrame, others: VehicleFrame[], reach = 14): number {
  const heading = subject.entity.rotation;
  const origin = subject.entity.position;
  let best = Number.POSITIVE_INFINITY;
  for (const other of others) {
    if (other.entity.id === subject.entity.id) continue;
    const dx = other.entity.position.x - origin.x;
    const dz = other.entity.position.z - origin.z;
    const along = dx * Math.sin(heading) + dz * Math.cos(heading);
    if (along <= 0 || along > reach) continue;
    const lateral = Math.abs(dx * Math.cos(heading) - dz * Math.sin(heading));
    if (lateral > (subject.entity.width + other.entity.width) * 0.5 + 0.35) continue;
    const distance = Math.hypot(dx, dz) - (subject.entity.length + other.entity.length) * 0.5;
    if (distance < best) best = distance;
  }
  return best;
}

/** Vehicles must not start a leg that another vehicle already occupies. */
export function reserveSpace(frame: VehicleFrame, horizonMetres: number, occupied: { x: number; z: number; radius: number }[]): boolean {
  const heading = frame.entity.rotation;
  for (const obstacle of occupied) {
    for (let step = 1; step <= 3; step += 1) {
      const point = forward(frame.entity.position, heading, (horizonMetres * step) / 3);
      if (Math.hypot(point.x - obstacle.x, point.z - obstacle.z) < obstacle.radius + frame.entity.width * 0.6) return true;
    }
  }
  return false;
}
