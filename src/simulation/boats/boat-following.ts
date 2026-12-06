import type { BoatFrame } from "./boat-types";

/** Distance to the nearest boat ahead in the same lane, or Infinity. */
export function inLaneAhead(subject: BoatAgentLike, others: BoatFrame[], reach = 26): number {
  const frame = subject.frame;
  const heading = frame.entity.heading;
  const origin = frame.entity.position;
  let best = Number.POSITIVE_INFINITY;
  for (const other of others) {
    if (other.entity.id === frame.entity.id) continue;
    const dx = other.entity.position.x - origin.x;
    const dz = other.entity.position.z - origin.z;
    const along = dx * Math.sin(heading) + dz * Math.cos(heading);
    if (along <= 0 || along > reach) continue;
    const lateral = Math.abs(dx * Math.cos(heading) - dz * Math.sin(heading));
    if (lateral > Math.max(frame.entity.width, other.entity.width) * 0.9) continue;
    const distance = Math.hypot(dx, dz) - (frame.entity.length + other.entity.length) * 0.5;
    if (distance < best) best = distance;
  }
  return best;
}

export interface BoatAgentLike {
  frame: BoatFrame;
}
