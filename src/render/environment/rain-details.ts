import type { TownWorld } from "../../world/types";
import { seededRandom } from "../../core/random";

/** A shallow puddle lying on the paving, in world metres. */
export interface PuddleSpot {
  x: number;
  z: number;
  radius: number;
  rotation: number;
}

/** A drip hanging off one eave, with its own fall phase so the row is not in step. */
export interface EaveDrip {
  x: number;
  y: number;
  z: number;
  phase: number;
  speed: number;
}

export interface RainDetailPlan {
  puddles: PuddleSpot[];
  drips: EaveDrip[];
}

export interface RainDetailOptions {
  maxPuddles?: number;
  maxDrips?: number;
  maxBuildings?: number;
}

const DEFAULTS = { maxPuddles: 64, maxDrips: 120, maxBuildings: 40 };

/**
 * Puddles sit on the middle of a street, drips hang off the eaves of the tallest
 * frontages. Both are planned once from the world seed: rain never invents
 * geometry per frame, it only turns these instances on.
 */
export function planRainDetails(world: TownWorld, options: RainDetailOptions = {}): RainDetailPlan {
  const maxPuddles = options.maxPuddles ?? DEFAULTS.maxPuddles;
  const maxDrips = options.maxDrips ?? DEFAULTS.maxDrips;
  const maxBuildings = options.maxBuildings ?? DEFAULTS.maxBuildings;
  const puddles: PuddleSpot[] = [];
  const drips: EaveDrip[] = [];

  const edges = [...world.roads.edges].sort((a, b) => a.id.localeCompare(b.id));
  for (const edge of edges) {
    if (puddles.length >= maxPuddles) break;
    if (!edge.points || edge.points.length < 2) continue;
    // Two puddles per street: one a third along, one two thirds along.
    for (const share of [1 / 3, 2 / 3]) {
      if (puddles.length >= maxPuddles) break;
      const spot = pointAlong(edge.points, share);
      if (!spot) continue;
      const random = seededRandom(`${world.seed}:rain:puddle:${edge.id}:${share.toFixed(2)}`);
      const across = (random() - 0.5) * Math.max(0.6, edge.width * 0.45);
      const normal = normalAt(edge.points);
      puddles.push({
        x: spot.x + normal.x * across,
        z: spot.z + normal.z * across,
        radius: 0.9 + random() * 1.6,
        rotation: random() * Math.PI,
      });
    }
  }

  const buildings = [...world.buildings]
    .filter((building) => building.height >= 2.4)
    .sort((a, b) => a.id.localeCompare(b.id))
    .slice(0, maxBuildings);
  for (const building of buildings) {
    if (drips.length >= maxDrips) break;
    const random = seededRandom(`${world.seed}:rain:drip:${building.id}`);
    const cos = Math.cos(building.rotation);
    const sin = Math.sin(building.rotation);
    const y = building.height * 0.94;
    // Three leaks along the two long sides, in the building's own frame.
    for (const along of [-0.32, 0, 0.32]) {
      if (drips.length >= maxDrips) break;
      const localX = along * building.width;
      const localZ = building.depth * 0.5;
      drips.push({
        x: building.position.x + localX * cos + localZ * sin,
        y,
        z: building.position.z - localX * sin + localZ * cos,
        phase: random() * 3.4,
        speed: 1.6 + random() * 1.1,
      });
    }
  }

  return { puddles, drips };
}

function pointAlong(points: readonly { x: number; z: number }[], share: number): { x: number; z: number } | null {
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    total += Math.hypot(points[index].x - points[index - 1].x, points[index].z - points[index - 1].z);
  }
  if (total <= 0) return null;
  let target = total * share;
  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1];
    const to = points[index];
    const length = Math.hypot(to.x - from.x, to.z - from.z);
    if (length <= 0) continue;
    if (target <= length) {
      const t = target / length;
      return { x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t };
    }
    target -= length;
  }
  const last = points[points.length - 1];
  return { x: last.x, z: last.z };
}

function normalAt(points: readonly { x: number; z: number }[]): { x: number; z: number } {
  const from = points[0];
  const to = points[points.length - 1];
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const length = Math.hypot(dx, dz) || 1;
  return { x: -dz / length, z: dx / length };
}
