import type { TownProp, PropKind, TownWorld } from "./types";
import type { TownConfig } from "./config";
import type { WorldPoint3 } from "./coordinates";
import { pointInPolygon } from "./coordinates/coordinate-utils";

let propSeq = 0;
function resetPropSeq(): void { propSeq = 0; }

function prop(kind: PropKind, pos: WorldPoint3, rotation: number, scale: number): TownProp {
  return { id: `prop-${(propSeq++).toString().padStart(4, "0")}`, kind, position: pos, rotation, scale };
}

/**
 * Populate the world with trees, street furniture and park details.
 * Trees go along sidewalks, in parks and lawns.
 * Lamps line arterial and collector roads.
 */
export function generateLandscape(
  config: TownConfig,
  world: Omit<TownWorld, "props">
): TownProp[] {
  resetPropSeq();
  const props: TownProp[] = [];
  const rng = world.config.seed.length > 0 ? makeRng(config.seed) : makeRng("fallback");
  const bounds = world.bounds;

  // Trees in parks (scattered).
  for (const green of world.greenSpaces) {
    if (green.kind !== "park") continue;
    const xs = green.polygon.map((p) => p.x);
    const zs = green.polygon.map((p) => p.z);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minZ = Math.min(...zs);
    const maxZ = Math.max(...zs);
    const density = Math.max(4, Math.round((maxX - minX) * (maxZ - minZ) / 220));
    for (let i = 0; i < density; i++) {
      const x = minX + rng() * (maxX - minX);
      const z = minZ + rng() * (maxZ - minZ);
      if (!pointInPolygon({ x, z }, green.polygon)) continue;
      props.push(prop("tree", { x, y: 0, z }, rng() * Math.PI * 2, 0.7 + rng() * 0.6));
    }
    // A few benches.
    const benchCount = 2 + Math.floor(rng() * 3);
    for (let i = 0; i < benchCount; i++) {
      const x = minX + rng() * (maxX - minX);
      const z = minZ + rng() * (maxZ - minZ);
      if (!pointInPolygon({ x, z }, green.polygon)) continue;
      props.push(prop("bench", { x, y: 0, z }, rng() * Math.PI * 2, 1));
    }
  }

  // Street trees along each road edge, spaced every ~14m, offset by sidewalk.
  for (const edge of world.roads.edges) {
    const a = edge.points[0];
    const b = edge.points[edge.points.length - 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 10) continue;
    const nx = -dz / len;
    const nz = dx / len;
    const spacing = 14;
    const count = Math.floor(len / spacing);
    const treeChance = edge.type === "arterial" ? 0.4 : edge.type === "collector" ? 0.55 : 0.7;
    const lampEvery = edge.type === "arterial" ? 3 : edge.type === "collector" ? 4 : 5;

    for (let i = 0; i <= count; i++) {
      const t = (i * spacing) / len;
      const cx = a.x + dx * t;
      const cz = a.z + dz * t;
      const offset = edge.width / 2 + config.sidewalkWidth * 0.6;
      for (const side of [-1, 1]) {
        const x = cx + nx * offset * side;
        const z = cz + nz * offset * side;
        if (
          x < bounds.minX + 1 || x > bounds.maxX - 1 ||
          z < bounds.minZ + 1 || z > bounds.maxZ - 1
        ) continue;

        if (rng() < treeChance) {
          props.push(prop("tree", { x, y: 0, z }, rng() * Math.PI * 2, 0.6 + rng() * 0.5));
        }
        if (i % lampEvery === 0 && side === 1) {
          props.push(prop("lamp", { x, y: 0, z }, Math.atan2(dx, dz), 1));
        }
        if (rng() < 0.08) {
          props.push(prop("bush", { x, y: 0, z }, rng() * Math.PI * 2, 0.8 + rng() * 0.4));
        }
      }
    }

    // One bin + sign per edge, near the midpoint.
    const midT = 0.5;
    const mx = a.x + dx * midT + nx * (edge.width / 2 + config.sidewalkWidth * 0.5);
    const mz = a.z + dz * midT + nz * (edge.width / 2 + config.sidewalkWidth * 0.5);
    if (mx > bounds.minX && mx < bounds.maxX && mz > bounds.minZ && mz < bounds.maxZ) {
      props.push(prop("bin", { x: mx, y: 0, z: mz }, 0, 1));
      props.push(prop("sign", { x: mx + nx * 0.6, y: 0, z: mz + nz * 0.6 }, 0, 1));
    }
  }

  return props;
}

function makeRng(seed: string): () => number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
