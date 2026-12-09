import type { Building, PlantSpecies, RiverSystem, RoadNetwork, TownProp, TownBlock } from "../types";
import type { TownConfig } from "../config";
import { riverDistance } from "../river/river-geometry";
import { NORTHERN_SONG_STREETS } from "../../data/styles/northern-song/street-config";
import { hashString, seededRandom } from "../../core/random";
import { distanceToPolygonEdge, pointInPolygon, polygonCentroid } from "../coordinates";
import { distanceToParkPaths, parkPathLines } from "./park-plan";

/**
 * 落位期避让。审计（src/world/spatial-audit.ts 的 auditTreesInBuildings /
 * auditDoorClearance）是裁判，这里的算式与它逐项对齐，只是把判定提前到放置时：
 * ①树冠外接圆不得与任何实心体矩形相交（建筑本体 + 组团里非 walkable 的院墙/影壁/殿屋）；
 * ②树心不得落在门洞正前方 1.8 × 3 m 净空走廊内。
 * 车、幌子等可移动道具不参与——审计也把它们算作「可挪走」，不在本轮清理范围。
 */
export interface PropAvoidance {
  solids: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }>;
  /** 每个门洞一条走廊：入口点 + 朝外法线（与审计的 outwardOf 同向）。 */
  doors: Array<{ x: number; z: number; dirX: number; dirZ: number }>;
}

/** 树冠半径，与 spatial-audit.ts 的 CANOPY_RADIUS 同表（裁判口径）。 */
const CANOPY_RADIUS: Partial<Record<TownProp["kind"], number>> = {
  tree: 1.45,
  willow: 1.4,
  pine: 1.25,
  bamboo: 0.65,
  bush: 0.7,
  "grass-tuft": 0.18,
};

const DOOR_CORRIDOR_WIDTH = 1.8;
const DOOR_CORRIDOR_DEPTH = 3;

/** 由建筑（含组团部件）建出避让清单。纯函数，可在 Node 里测。 */
export function buildPropAvoidance(buildings: Building[]): PropAvoidance {
  const solids: PropAvoidance["solids"] = [];
  const doors: PropAvoidance["doors"] = [];
  for (const building of buildings) {
    const cos = Math.abs(Math.cos(building.rotation));
    const sin = Math.abs(Math.sin(building.rotation));
    const halfX = (cos * building.width + sin * building.depth) / 2;
    const halfZ = (sin * building.width + cos * building.depth) / 2;
    const compound = building.historical?.compound;
    if (!compound) {
      solids.push({
        minX: building.position.x - halfX,
        maxX: building.position.x + halfX,
        minZ: building.position.z - halfZ,
        maxZ: building.position.z + halfZ,
      });
    } else {
      const rotCos = Math.cos(building.rotation);
      const rotSin = Math.sin(building.rotation);
      for (const part of compound.parts) {
        if (part.walkable || part.height < 1.5) continue;
        let minX = Number.POSITIVE_INFINITY;
        let maxX = Number.NEGATIVE_INFINITY;
        let minZ = Number.POSITIVE_INFINITY;
        let maxZ = Number.NEGATIVE_INFINITY;
        for (const corner of [
          { x: part.x - part.width / 2, z: part.z - part.depth / 2 },
          { x: part.x + part.width / 2, z: part.z - part.depth / 2 },
          { x: part.x + part.width / 2, z: part.z + part.depth / 2 },
          { x: part.x - part.width / 2, z: part.z + part.depth / 2 },
        ]) {
          const x = building.position.x + corner.x * rotCos + corner.z * rotSin;
          const z = building.position.z - corner.x * rotSin + corner.z * rotCos;
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x);
          minZ = Math.min(minZ, z);
          maxZ = Math.max(maxZ, z);
        }
        solids.push({ minX, maxX, minZ, maxZ });
      }
    }
    doors.push({
      x: building.entrance.x,
      z: building.entrance.z,
      dirX: Math.sin(building.rotation),
      dirZ: Math.cos(building.rotation),
    });
  }
  return { solids, doors };
}

function distanceToSolid(x: number, z: number, box: PropAvoidance["solids"][number]): number {
  const dx = Math.max(box.minX - x, 0, x - box.maxX);
  const dz = Math.max(box.minZ - z, 0, z - box.maxZ);
  return Math.hypot(dx, dz);
}

/** 树冠是否压到实心体，或树心是否落在门洞净空走廊里。 */
export function propBlocked(
  kind: TownProp["kind"],
  x: number,
  z: number,
  scale: number,
  avoidance: PropAvoidance
): boolean {
  const base = CANOPY_RADIUS[kind];
  if (!base) return false;
  const radius = base * scale;
  for (const solid of avoidance.solids) {
    if (distanceToSolid(x, z, solid) < radius) return true;
  }
  for (const door of avoidance.doors) {
    const rx = x - door.x;
    const rz = z - door.z;
    const u = rx * door.dirX + rz * door.dirZ;
    const v = rx * -door.dirZ + rz * door.dirX;
    if (Math.abs(v) - radius >= DOOR_CORRIDOR_WIDTH / 2) continue;
    if (u - radius >= DOOR_CORRIDOR_DEPTH || u + radius <= 0) continue;
    return true;
  }
  return false;
}

/** 审计的占地半径表（spatial-audit.ts 的 PROP_FOOTPRINT_RADIUS），门洞净空挪位时按同一张表算。 */
const PROP_RADIUS: Partial<Record<TownProp["kind"], number>> = {
  lamp: 0.25,
  bench: 0.9,
  bin: 0.3,
  sign: 0.4,
  crate: 0.4,
  basket: 0.3,
  barrel: 0.35,
  jar: 0.3,
  table: 0.7,
  counter: 0.9,
  shelf: 0.6,
  awning: 0.9,
  signpost: 0.2,
  wheelbarrow: 0.7,
  cart: 1.1,
  "mooring-post": 0.2,
  "awning-stall": 1.4,
  plank: 0.8,
  reed: 0.5,
  "flower-bed": 1,
  "grass-tuft": 0.18,
  "stone-lantern": 0.3,
  planter: 0.6,
  "stone-stele": 0.5,
  "incense-burner": 0.5,
  rockery: 1.2,
  "river-rock": 0.8,
  "water-stairs": 1,
};

/** 横向挪位上限（米）。超过这个量就不挪了：雨棚摊位本来就得立在门口，留给审计报 warn。 */
const DOOR_RELIEF_MAX_SHIFT = 2.2;

/**
 * 门口净空里的小件（手车、坛罐、招牌）横向挪出门洞走廊——挪位不删件，道具 id 也不变。
 * 判定与 spatial-audit.ts 的 auditDoorClearance 同一算式：走廊宽 1.8 m、深 3 m、道具按外接圆。
 */
export function relieveDoorCorridors(
  props: readonly TownProp[],
  avoidance: PropAvoidance,
  isDry?: (x: number, z: number) => boolean
): TownProp[] {
  const clear = (x: number, z: number, radius: number): boolean => {
    for (const solid of avoidance.solids) {
      if (distanceToSolid(x, z, solid) < radius) return false;
    }
    return true;
  };
  const inCorridor = (x: number, z: number, radius: number): PropAvoidance["doors"][number] | null => {
    for (const door of avoidance.doors) {
      const rx = x - door.x;
      const rz = z - door.z;
      const u = rx * door.dirX + rz * door.dirZ;
      const v = rx * -door.dirZ + rz * door.dirX;
      if (Math.abs(v) - radius >= DOOR_CORRIDOR_WIDTH / 2) continue;
      if (u - radius >= DOOR_CORRIDOR_DEPTH || u + radius <= 0) continue;
      return door;
    }
    return null;
  };

  return props.map((prop) => {
    const radius = (CANOPY_RADIUS[prop.kind] ?? PROP_RADIUS[prop.kind] ?? 0) * prop.scale;
    if (radius <= 0) return prop;
    const door = inCorridor(prop.position.x, prop.position.z, radius);
    if (!door) return prop;
    const sideX = -door.dirZ;
    const sideZ = door.dirX;
    const v = (prop.position.x - door.x) * sideX + (prop.position.z - door.z) * sideZ;
    const shift = DOOR_CORRIDOR_WIDTH / 2 + radius + 0.02 - Math.abs(v);
    if (shift <= 0 || shift > DOOR_RELIEF_MAX_SHIFT) return prop;
    const preferred = v >= 0 ? 1 : -1;
    // 优先挪向远离门口的一侧；那一侧被墙或别的道具挡死时再试另一侧。
    for (const sign of [preferred, -preferred]) {
      const x = round(prop.position.x + sideX * sign * shift, 3);
      const z = round(prop.position.z + sideZ * sign * shift, 3);
      if (!clear(x, z, radius)) continue;
      if (inCorridor(x, z, radius)) continue;
      if (isDry && !isDry(x, z)) continue;
      return { ...prop, position: { ...prop.position, x, z } };
    }
    return prop;
  });
}

/** Stable species roll. Position, not array order, decides the tree's identity. */
function treeSpeciesAt(seed: string, x: number, z: number): PlantSpecies {
  const roll = hashString(`${seed}:species:${round(x, 1)}:${round(z, 1)}`) % 100;
  if (roll < 46) return "locust";
  if (roll < 68) return "maple";
  if (roll < 82) return "ginkgo";
  if (roll < 93) return "peach";
  return "cypress";
}

/**
 * Street furniture for a Song town: trees in the alley shade, signposts where
 * roads meet, and handcarts where goods are actually loaded.
 */
export function generateHistoricalProps(
  config: TownConfig,
  network: RoadNetwork,
  blocks: TownBlock[],
  river?: RiverSystem,
  avoidance?: PropAvoidance
): TownProp[] {
  const rng = seededRandom(`${config.seed}:northern-song:props`);
  const props: TownProp[] = [];
  let seq = 0;

  const halfW = config.width / 2 - 0.8;
  const halfD = config.depth / 2 - 0.8;
  const isDry = (x: number, z: number) => {
    if (Math.abs(x) > halfW || Math.abs(z) > halfD) return false;
    if (!river) return true;
    return riverDistance(river, { x, z }) > river.width / 2 + 1.2;
  };

  const add = (
    kind: TownProp["kind"],
    x: number,
    z: number,
    rotation: number,
    scale: number,
    species?: PlantSpecies
  ) => {
    if (!isDry(x, z)) return;
    // 被拒的道具不消耗 rng，所以加避让前后同 seed 的其余道具位置逐字节一致。
    if (avoidance && propBlocked(kind, x, z, scale, avoidance)) return;
    props.push({
      id: `sprop-${(seq++).toString().padStart(4, "0")}`,
      kind,
      position: { x: round(x, 3), y: 0, z: round(z, 3) },
      rotation: round(rotation, 3),
      scale: round(scale, 3),
      variant: Math.floor(rng() * 4),
      ...(species ? { species } : {}),
    });
  };

  for (const edge of network.edges) {
    const rule = edge.streetClass ? NORTHERN_SONG_STREETS[edge.streetClass] : null;
    const treeChance = rule ? rule.treeDensity : 0.4;
    for (let i = 0; i < edge.points.length - 1; i++) {
      const a = edge.points[i];
      const b = edge.points[i + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 6) continue;
      const dx = (b.x - a.x) / len;
      const dz = (b.z - a.z) / len;
      const nx = -dz;
      const nz = dx;

      for (let d = 6; d < len - 3; d += 13) {
        if (rng() > treeChance) continue;
        const side = rng() < 0.5 ? 1 : -1;
        const off = edge.width / 2 + 1.05;
        const x = a.x + dx * d + nx * off * side;
        const z = a.z + dz * d + nz * off * side;
        const rotation = rng() * Math.PI * 2;
        const scale = 0.75 + rng() * 0.5;
        if (rng() < 0.12) add("bush", x, z, rotation, scale);
        else add("tree", x, z, rotation, scale, treeSpeciesAt(config.seed, x, z));
      }

      if (edge.streetClass === "market-main" || edge.streetClass === "bridge-approach") {
        for (let d = 9; d < len - 4; d += 17) {
          const side = rng() < 0.5 ? 1 : -1;
          const off = edge.width / 2 + 2.3;
          add(
            rng() < 0.6 ? "wheelbarrow" : "cart",
            a.x + dx * d + nx * off * side,
            a.z + dz * d + nz * off * side,
            Math.atan2(dz, dx) + (side > 0 ? 0 : Math.PI),
            0.9 + rng() * 0.2
          );
        }
      }
    }
  }

  for (const node of network.nodes) {
    if (node.type !== "intersection") continue;
    if (rng() > 0.35) continue;
    const angle = rng() * Math.PI * 2;
    add("signpost", node.position.x + Math.cos(angle) * 2.6, node.position.z + Math.sin(angle) * 2.6, angle, 1);
  }

  if (river) {
    for (let i = 0; i < river.centerline.length - 1; i += 1) {
      const a = river.centerline[i];
      const b = river.centerline[i + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 4) continue;
      const dx = (b.x - a.x) / len;
      const dz = (b.z - a.z) / len;
      const off = river.width / 2 + river.bankWidth * 0.58;
      for (let d = 8; d < len; d += 27) {
        const side = rng() < 0.5 ? 1 : -1;
        const x = a.x + dx * d - dz * off * side;
        const z = a.z + dz * d + dx * off * side;
        add("willow", x, z, Math.atan2(dx, dz), 0.8 + rng() * 0.35);
      }
    }
  }

  for (const block of blocks) {
    if (block.zone !== "civic") continue;
    if (block.area < 700) continue;
    const c = polygonCentroid(block.polygon);
    const radius = Math.min(18, Math.sqrt(block.area) * 0.24);
    for (let i = 0; i < 6; i += 1) {
      const angle = (i / 6) * Math.PI * 2 + 0.4;
      add("tree", c.x + Math.cos(angle) * radius, c.z + Math.sin(angle) * radius, angle, 1.02, "cypress");
    }
  }

  for (const block of blocks) {
    if (block.zone !== "residential") continue;
    if (block.area < 500) continue;
    const c = polygonCentroid(block.polygon);
    const radius = Math.min(13, Math.sqrt(block.area) * 0.3);
    for (let i = 0; i < 2; i += 1) {
      const angle = Math.PI * 0.25 + i * Math.PI + rng() * 0.4;
      add("tree", c.x + Math.cos(angle) * radius, c.z + Math.sin(angle) * radius, angle, 1.04, "peach");
    }
  }

  for (const block of blocks) {
    if (block.zone !== "park") continue;
    const c = polygonCentroid(block.polygon);
    const parkRng = seededRandom(`${config.seed}:park:${block.id}`);
    const paths = parkPathLines(block);
    const groveRadius = Math.min(24, Math.sqrt(block.area) * 0.3);
    const groves = ([
      { angle: 0.35, species: "maple" },
      { angle: 2.45, species: "ginkgo" },
      { angle: 4.55, species: "peach" },
    ] as { angle: number; species: PlantSpecies }[]).map((grove) => ({
      x: c.x + Math.cos(grove.angle) * groveRadius,
      z: c.z + Math.sin(grove.angle) * groveRadius,
      species: grove.species,
    }));
    const ringRadius = Math.min(19, Math.max(10, Math.sqrt(block.area) * 0.27));

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const point of block.polygon) {
      minX = Math.min(minX, point.x);
      maxX = Math.max(maxX, point.x);
      minZ = Math.min(minZ, point.z);
      maxZ = Math.max(maxZ, point.z);
    }

    const treeCap = Math.min(300, Math.max(190, Math.round(block.area / 16)));
    let planted = 0;
    for (let gx = minX + 2; gx <= maxX - 2 && planted < treeCap; gx += 2.5) {
      for (let gz = minZ + 2; gz <= maxZ - 2 && planted < treeCap; gz += 2.5) {
        const jitter = seededRandom(`${config.seed}:park:${block.id}:${gx.toFixed(1)}:${gz.toFixed(1)}`);
        const x = gx + (jitter() - 0.5) * 2.2;
        const z = gz + (jitter() - 0.5) * 2.2;
        if (!pointInPolygon({ x, z }, block.polygon)) continue;
        const scale = 1.0 + jitter() * 0.4;
        if (distanceToPolygonEdge({ x, z }, block.polygon) < 2.8 + scale * 1.5) continue;
        if (distanceToParkPaths(x, z, paths) < 1.4 + scale * 1.5) continue;
        if (Math.hypot(x - c.x, z - c.z) < 7.6) continue;
        const grove = groves.find((g) => Math.hypot(x - g.x, z - g.z) < 19);
        const density = grove ? 0.95 : 0.24;
        if (jitter() > density) continue;
        if (propBlocked("tree", x, z, scale, avoidance ?? { solids: [], doors: [] })) continue;
        const species = jitter() < 0.7 && grove ? grove.species : treeSpeciesAt(config.seed, x, z);
        add("tree", x, z, jitter() * Math.PI * 2, scale, species);
        planted += 1;
      }
    }

    for (let i = 0; i < 46; i += 1) {
      const angle = parkRng() * Math.PI * 2;
      const radius = 7 + parkRng() * (ringRadius - 2);
      const x = c.x + Math.cos(angle) * radius;
      const z = c.z + Math.sin(angle) * radius;
      if (!pointInPolygon({ x, z }, block.polygon)) continue;
      if (distanceToPolygonEdge({ x, z }, block.polygon) < 1.6) continue;
      if (distanceToParkPaths(x, z, paths) < 2.2) continue;
      add("bush", x, z, parkRng() * Math.PI * 2, 0.8 + parkRng() * 0.45);
    }

    for (let i = 0; i < 12; i += 1) {
      const angle = (i / 12) * Math.PI * 2 + 0.14;
      add(
        "flower-bed",
        c.x + Math.cos(angle) * (ringRadius + 2.35),
        c.z + Math.sin(angle) * (ringRadius + 2.35),
        angle,
        0.85 + (i % 3) * 0.08
      );
    }

    for (let i = 0; i < 80; i += 1) {
      const angle = parkRng() * Math.PI * 2;
      const radius = Math.sqrt(parkRng()) * Math.sqrt(block.area) * 0.46;
      const x = c.x + Math.cos(angle) * radius;
      const z = c.z + Math.sin(angle) * radius;
      if (!pointInPolygon({ x, z }, block.polygon)) continue;
      if (distanceToPolygonEdge({ x, z }, block.polygon) < 0.9) continue;
      if (distanceToParkPaths(x, z, paths) < 1.5) continue;
      add("grass-tuft", x, z, parkRng() * Math.PI * 2, 0.7 + parkRng() * 0.6);
    }

    for (let i = 0; i < 3; i += 1) {
      const angle = (i / 3) * Math.PI * 2 + 0.5;
      add("bench", c.x + Math.cos(angle) * (ringRadius + 1.7), c.z + Math.sin(angle) * (ringRadius + 1.7), angle + Math.PI / 2, 1);
    }
  }

  return props;
}

function round(v: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}
