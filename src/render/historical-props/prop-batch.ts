import * as THREE from "three";
import type { PlantSpecies, PropKind, TownProp } from "../../world/types";
import type { Season } from "../../simulation/calendar/calendar-types";
import { propParts, type PropPart } from "./prop-parts";
import { PROP_WIND_ATTRIBUTE, propPartWeight, propWindSeed, propWindWeight } from "./prop-wind";

/** Key of the single vertex-coloured batch that every plain part is merged into. */
export const PROP_OPAQUE_KEY = "opaque";

/**
 * One draw call worth of props. Plain parts share one geometry and carry their
 * own colour per vertex; parts that glow cannot (a standard material has a
 * single emissive term per mesh, and emissive is not a vertex attribute) so
 * every (colour, strength) pair keeps a batch of its own.
 */
export interface PropBatchPlan {
  key: string;
  /** Material colour. White for the vertex-coloured batch, the part colour for emissive ones. */
  color: string;
  emissive?: number;
  vertexColors: boolean;
  geometry: THREE.BufferGeometry;
  triangles: number;
}

/** Boats sit low in the water, planks lie by the waterline, everything else stands on grade. */
export function propBaseHeight(kind: PropKind): number {
  if (kind === "boat") return -0.32;
  if (kind === "plank") return -0.1;
  return 0;
}

/** A season and how far the term has run, 0 at its first day and 1 at the next term. */
export interface PropSeason {
  season: Season;
  progress: number;
  /** 0…1 snow held on branches and leaves; independent of the season clock. */
  snowCoverage?: number;
}

const SEASON_ORDER: Season[] = ["spring", "summer", "autumn", "winter"];

/** Canopy palettes keyed by a stable species id, not by a prop index. */
const TREE_FOLIAGE: Record<PlantSpecies, Record<Season, readonly string[]>> = {
  locust: {
    spring: ["#7fae68", "#95bf7a", "#6f9d58", "#a9c88a"],
    summer: ["#6e9c5a", "#7eab68", "#5e8c4e", "#8cb878"],
    autumn: ["#b37a3c", "#c7924a", "#8f6234", "#d0a25a"],
    winter: ["#6f7566", "#7c8173", "#5d6558", "#8a8d7e"],
  },
  maple: {
    spring: ["#8fbd70", "#a5cc82", "#7caa5f", "#b4d592"],
    summer: ["#5f8a4e", "#719d5b", "#527c45", "#7faa66"],
    autumn: ["#b4492f", "#c95c36", "#9b3928", "#d9773f"],
    winter: ["#73645a", "#806e61", "#655950", "#8b796b"],
  },
  ginkgo: {
    spring: ["#a9c978", "#b8d688", "#98b96a", "#c4df96"],
    summer: ["#7fa85d", "#8fb96a", "#6f9851", "#9dc579"],
    autumn: ["#d3b23f", "#e0c24e", "#bfa036", "#ead36b"],
    winter: ["#7b705c", "#867a64", "#6c6252", "#91856e"],
  },
  peach: {
    spring: ["#9bc273", "#afd187", "#89b164", "#bddb98"],
    summer: ["#7fa85d", "#8fb96a", "#6f9851", "#9dc579"],
    autumn: ["#c08a45", "#d09d55", "#a8763a", "#d9ad69"],
    winter: ["#74695f", "#817468", "#665d55", "#8d7e70"],
  },
  cypress: {
    spring: ["#4b6848", "#55734f", "#43603f", "#5f7c57"],
    summer: ["#3f5b3e", "#486446", "#385237", "#506e4c"],
    autumn: ["#435f3f", "#4d6a47", "#3b5639", "#56744e"],
    winter: ["#354b34", "#3f573c", "#2e432e", "#496247"],
  },
};

/** Spring blossom palette; hidden outside the peach's short bloom window. */
const PEACH_BLOOM = ["#E39AA4", "#EDAEB4", "#F4C0C4"] as const;

function previousSeason(season: Season): Season {
  return SEASON_ORDER[(SEASON_ORDER.indexOf(season) + 3) % 4];
}

function smoothstep(value: number): number {
  const p = Math.min(1, Math.max(0, value));
  return p * p * (3 - 2 * p);
}

/**
 * Leaf fall finishes early in winter (within about three weeks), so 小雪 already
 * reads as bare branches; spring buds likewise open before the season midpoint.
 * Summer and autumn keep the whole term for their slow colour shift.
 */
function leafProgress(season: Season, progress: number): number {
  if (season === "winter") return Math.min(1, Math.max(0, progress) / 0.22);
  if (season === "spring") return Math.min(1, Math.max(0, progress) / 0.55);
  if (season === "autumn") return Math.min(1, Math.max(0, progress) / 0.5);
  return progress;
}

/**
 * Which parts of a prop are leaves/blooms rather than trunk, stone or cloth.
 * A winter crown must shrink around its own lobes; moving the trunk would
 * lift the whole tree off the ground.
 */
function isFoliage(kind: PropKind, index: number): boolean {
  switch (kind) {
    case "tree":
      return index >= 1 && index <= 4;
    case "willow":
    case "pine":
    case "bamboo":
      return index > 0;
    case "bush":
      return index === 0;
    case "flower-bed":
      return index >= 3 && index <= 5;
    case "planter":
      return index === 1;
    case "reed":
      return index === 1;
    default:
      return false;
  }
}

/** Crown radius relative to summer, by species. Evergreens keep their silhouette. */
const CROWN_SCALE: Partial<Record<PropKind, Record<Season, number>>> = {
  tree: { spring: 0.84, summer: 1, autumn: 0.92, winter: 0.42 },
  bush: { spring: 0.82, summer: 1, autumn: 0.9, winter: 0.5 },
  willow: { spring: 0.8, summer: 1, autumn: 0.88, winter: 0.4 },
  pine: { spring: 1, summer: 1, autumn: 1, winter: 1 },
  bamboo: { spring: 0.94, summer: 1, autumn: 0.96, winter: 0.86 },
  "flower-bed": { spring: 0.82, summer: 1, autumn: 0.86, winter: 0.55 },
  planter: { spring: 0.86, summer: 1, autumn: 0.86, winter: 0.62 },
  reed: { spring: 0.82, summer: 1, autumn: 0.9, winter: 0.62 },
};

/** Flower-bed foliage and stems keep green until autumn, then dry to straw. */
const FLOWER_STEM_COLORS: Record<Season, string> = {
  spring: "#7FAE68",
  summer: "#6E8A50",
  autumn: "#8B8450",
  winter: "#6F7466",
};

/** Seasonal leaf and bloom colours; the previous season is mixed in by progress. */
const FOLIAGE_COLORS: Partial<Record<PropKind, Record<Season, readonly string[]>>> = {
  tree: {
    spring: ["#7fae68", "#95bf7a", "#6f9d58", "#a9c88a"],
    summer: ["#6e9c5a", "#7eab68", "#5e8c4e", "#8cb878"],
    autumn: ["#b37a3c", "#c7924a", "#8f6234", "#d0a25a"],
    winter: ["#6f7566", "#7c8173", "#5d6558", "#8a8d7e"],
  },
  bush: {
    spring: ["#7fae68", "#95bf7a", "#6f9d58"],
    summer: ["#6e9c5a", "#7eab68", "#5e8c4e"],
    autumn: ["#b37a3c", "#c7924a", "#8f6234"],
    winter: ["#6f7566", "#7c8173", "#5d6558"],
  },
  willow: {
    spring: ["#87a56b", "#94b477", "#7a9660"],
    summer: ["#6e8a50", "#7d9a5a", "#89a467"],
    autumn: ["#b08a4a", "#c29a58", "#9b753e"],
    winter: ["#6b705f", "#797d6b", "#5c6254"],
  },
  pine: {
    spring: ["#4f6b46", "#57744c", "#5f7d53"],
    summer: ["#4f6b46", "#57744c", "#5f7d53"],
    autumn: ["#526a46", "#5b7550", "#647d57"],
    winter: ["#3f5238", "#486041", "#506a49"],
  },
  bamboo: {
    spring: ["#8ca35e", "#94aa66", "#7e9454"],
    summer: ["#7c9455", "#87a05d", "#6f874c"],
    autumn: ["#98985a", "#a7a462", "#899150"],
    winter: ["#5e6f48", "#6a7a50", "#566543"],
  },
  "flower-bed": {
    // Spring is the only blooming window; once the term turns, the same
    // batched crowns read as leaves rather than year-round pink blobs.
    spring: ["#c97f7f", "#d8b45f", "#b86f86"],
    summer: ["#6e9c5a", "#7eab68", "#5e8c4e"],
    autumn: ["#8b8450", "#9a8a52", "#7f7448"],
    winter: ["#6f7466", "#7c735c", "#5e6557"],
  },
  planter: {
    spring: ["#7fae68", "#95bf7a", "#6f9d58"],
    summer: ["#6e9c5a", "#7eab68", "#5e8c4e"],
    autumn: ["#b37a3c", "#c7924a", "#8f6234"],
    winter: ["#6f7566", "#7c8173", "#5d6558"],
  },
  reed: {
    spring: ["#9aa87e", "#8c9a72", "#aab88c"],
    summer: ["#9aa87e", "#a8b58a", "#8c9a72"],
    autumn: ["#b09a6a", "#c0aa76", "#9a8458"],
    winter: ["#807b68", "#8d8874", "#726e5d"],
  },
};

function partIsFoliage(kind: PropKind, part: PropPart, index: number): boolean {
  if (part.role) return part.role === "foliage";
  return isFoliage(kind, index);
}

function partIsBloom(part: PropPart): boolean {
  return part.role === "bloom";
}

/** Relative crown size by species; deciduous trees shrink to bare wood in winter. */
const TREE_CROWN_SCALE: Record<PlantSpecies, Record<Season, number>> = {
  locust: { spring: 0.84, summer: 1, autumn: 0.92, winter: 0.001 },
  maple: { spring: 0.86, summer: 1, autumn: 0.94, winter: 0.001 },
  ginkgo: { spring: 0.82, summer: 1, autumn: 0.9, winter: 0.001 },
  peach: { spring: 0.72, summer: 0.94, autumn: 0.86, winter: 0.001 },
  cypress: { spring: 1, summer: 1, autumn: 1, winter: 1 },
};

/** Blossom opens in early spring and is gone before the term turns. */
function bloomScale(season: Season, progress: number): number {
  if (season !== "spring") return 0.001;
  const open = 0.55 + 0.45 * smoothstep(progress / 0.18);
  const fade = 1 - smoothstep((progress - 0.55) / 0.28);
  return 0.001 + open * fade * 0.999;
}

function isEvergreen(kind: PropKind, species: PlantSpecies): boolean {
  return kind === "pine" || (kind === "tree" && species === "cypress");
}

function seasonTint(
  kind: PropKind,
  species: PlantSpecies,
  part: PropPart,
  index: number,
  season: Season,
  progress: number,
): THREE.Color | null {
  if (kind === "flower-bed" && (index === 1 || index === 2)) {
    const from = FLOWER_STEM_COLORS[previousSeason(season)];
    const to = FLOWER_STEM_COLORS[season];
    return new THREE.Color(from).lerp(new THREE.Color(to), smoothstep(leafProgress(season, progress)));
  }
  if (partIsBloom(part)) {
    return new THREE.Color(PEACH_BLOOM[index % PEACH_BLOOM.length]);
  }
  const palette = kind === "tree" ? TREE_FOLIAGE[species] : FOLIAGE_COLORS[kind];
  if (!palette || !partIsFoliage(kind, part, index)) return null;
  const previous = previousSeason(season);
  const from = palette[previous][index % palette[previous].length];
  const to = palette[season][index % palette[season].length];
  const blend = season === "spring" ? 0.35 + 0.65 * smoothstep(leafProgress(season, progress)) : smoothstep(leafProgress(season, progress));
  return new THREE.Color(from).lerp(new THREE.Color(to), blend);
}

function crownScale(
  kind: PropKind,
  species: PlantSpecies,
  part: PropPart,
  index: number,
  season: Season,
  progress: number,
): number {
  if (partIsBloom(part)) return bloomScale(season, progress);
  if (!partIsFoliage(kind, part, index)) return 1;
  const table = kind === "tree" ? TREE_CROWN_SCALE[species] : CROWN_SCALE[kind];
  if (!table) return 1;
  const from = table[previousSeason(season)];
  const to = table[season];
  const blend = season === "spring" ? 0.72 + 0.28 * smoothstep(leafProgress(season, progress)) : smoothstep(leafProgress(season, progress));
  return from + (to - from) * blend;
}

/** A collapsed canopy/bloom is invisible; skip its vertices instead of writing degenerates. */
function partCollapsed(
  kind: PropKind,
  species: PlantSpecies,
  part: PropPart,
  index: number,
  season?: PropSeason,
): boolean {
  if (part.role === "snow") return !season || (season.snowCoverage ?? 0) < 0.05;
  if (!season) return false;
  if (isEvergreen(kind, species)) return false;
  if (!partIsBloom(part) && !partIsFoliage(kind, part, index)) return false;
  return crownScale(kind, species, part, index, season.season, season.progress) < 0.01;
}

interface PartSource {
  positions: ArrayLike<number>;
  normals: ArrayLike<number> | null;
  uvs: ArrayLike<number> | null;
  index: ArrayLike<number> | null;
  /** Vertex count after index expansion. */
  count: number;
}

interface AttributeLike {
  readonly itemSize: number;
  readonly count: number;
  readonly array: ArrayLike<number>;
  getComponent(index: number, component: number): number;
}

interface KindSource {
  parts: PropPart[];
  sources: PartSource[];
  tints: THREE.Color[];
  /** Bounding-box centre of every part; winter crowns shrink around these. */
  centers: THREE.Vector3[];
  /** Tallest vertex of the kind, in prop-local metres; the wind falloff denominator. */
  crownTop: number;
}

interface BatchHeader {
  key: string;
  color: string;
  emissive?: number;
  vertices: number;
}

interface BatchBuffer {
  color: string;
  emissive?: number;
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  colors: Float32Array | null;
  /** vec2(sway weight, phase seed) per vertex; see prop-wind.ts. */
  wind: Float32Array;
  cursor: number;
}

/** Verbatim copy of the attribute values, so the fast path never depends on the buffer type. */
function readFloats(attribute: AttributeLike | undefined, itemSize: number): ArrayLike<number> | null {
  if (!attribute || attribute.itemSize !== itemSize) return null;
  const array = attribute.array;
  if (array instanceof Float32Array) return array;
  const copy = new Float32Array(attribute.count * itemSize);
  for (let i = 0; i < attribute.count; i += 1) {
    for (let c = 0; c < itemSize; c += 1) copy[i * itemSize + c] = attribute.getComponent(i, c);
  }
  return copy;
}

function toSource(geometry: THREE.BufferGeometry): PartSource | null {
  const positions = readFloats(geometry.getAttribute("position"), 3);
  if (!positions) return null;
  const index = geometry.getIndex();
  return {
    positions,
    normals: readFloats(geometry.getAttribute("normal"), 3),
    uvs: readFloats(geometry.getAttribute("uv"), 2),
    index: index ? index.array : null,
    count: index ? index.count : positions.length / 3,
  };
}

function batchKeyOf(part: PropPart): string {
  return part.emissive ? `emissive:${part.color}:${part.emissive}` : PROP_OPAQUE_KEY;
}

/** Prop parts are built fresh per call, so they are read once per kind and then released. */
function kindSource(cache: Map<string, KindSource>, kind: PropKind, species: PlantSpecies): KindSource {
  const key = `${kind}:${species}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const parts: PropPart[] = [];
  const sources: PartSource[] = [];
  const tints: THREE.Color[] = [];
  const centers: THREE.Vector3[] = [];
  let crownTop = 0;
  for (const part of propParts(kind, species)) {
    const source = toSource(part.geometry);
    part.geometry.computeBoundingBox();
    const box = part.geometry.boundingBox;
    if (box) crownTop = Math.max(crownTop, box.max.y + (part.y ?? 0));
    const center = box ? box.getCenter(new THREE.Vector3()) : new THREE.Vector3();
    part.geometry.dispose();
    if (!source) continue;
    parts.push(part);
    sources.push(source);
    tints.push(new THREE.Color(part.color));
    centers.push(center);
  }
  const entry: KindSource = { parts, sources, tints, centers, crownTop };
  cache.set(key, entry);
  return entry;
}

/**
 * Merges a prop list into as few draw calls as the material model allows: one
 * vertex-coloured mesh for every plain part, plus one per emissive variant.
 * Geometry is written straight into typed arrays (no per-instance clone) so the
 * whole street archives in a few milliseconds.
 */
export function planPropBatches(props: TownProp[], season?: PropSeason): PropBatchPlan[] {
  if (props.length === 0) return [];

  const cache = new Map<string, KindSource>();
  const headers = new Map<string, BatchHeader>();
  const order: string[] = [];

  for (const prop of props) {
    const species = prop.kind === "tree" ? prop.species ?? "locust" : "locust";
    const source = kindSource(cache, prop.kind, species);
    source.parts.forEach((part, index) => {
      if (partCollapsed(prop.kind, species, part, index, season)) return;
      const key = batchKeyOf(part);
      let header = headers.get(key);
      if (!header) {
        header = {
          key,
          color: part.emissive ? part.color : "#ffffff",
          emissive: part.emissive,
          vertices: 0,
        };
        headers.set(key, header);
        order.push(key);
      }
      header.vertices += source.sources[index].count;
    });
  }

  const buffers = new Map<string, BatchBuffer>();
  for (const key of order) {
    const header = headers.get(key);
    if (!header) continue;
    buffers.set(key, {
      color: header.color,
      emissive: header.emissive,
      positions: new Float32Array(header.vertices * 3),
      normals: new Float32Array(header.vertices * 3),
      uvs: new Float32Array(header.vertices * 2),
      colors: header.emissive ? null : new Float32Array(header.vertices * 3),
      wind: new Float32Array(header.vertices * 2),
      cursor: 0,
    });
  }

  const matrix = new THREE.Matrix4();
  const normalMatrix = new THREE.Matrix3();
  const origin = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const vertex = new THREE.Vector3();
  const normal = new THREE.Vector3();

  for (const prop of props) {
    const species = prop.kind === "tree" ? prop.species ?? "locust" : "locust";
    const source = kindSource(cache, prop.kind, species);
    const size = prop.scale || 1;
    scale.set(size, size, size);
    quaternion.setFromAxisAngle(up, prop.rotation);
    const lift = propBaseHeight(prop.kind);
    const seed = propWindSeed(prop.position.x, prop.position.z);
    source.parts.forEach((part, index) => {
      if (partCollapsed(prop.kind, species, part, index, season)) return;
      const buffer = buffers.get(batchKeyOf(part));
      const part0 = source.sources[index];
      // Pine and cypress keep their needles; every other canopy drops to wood.
      const winterEvergreen =
        season?.season === "winter" &&
        isEvergreen(prop.kind, species) &&
        partIsFoliage(prop.kind, part, index);
      const tint = season
        ? seasonTint(prop.kind, species, part, index, season.season, season.progress) ?? source.tints[index]
        : source.tints[index];
      const snow = Math.min(1, Math.max(0, season?.snowCoverage ?? 0));
      if (snow > 0.02 && !part.emissive && part.role !== "trunk" && part.role !== "branch") {
        tint.lerp(new THREE.Color("#DFE5E6"), snow * 0.62);
      }
      const crown = winterEvergreen
        ? 1
        : season
          ? crownScale(prop.kind, species, part, index, season.season, season.progress)
          : 1;
      const center = source.centers[index];
      if (!buffer) return;
      const weight = propPartWeight(prop.kind, index);
      const wind = buffer.wind;
      const partLift = part.y ?? 0;
      origin.set(prop.position.x, prop.position.y + lift + (part.y ?? 0), prop.position.z);
      matrix.compose(origin, quaternion, scale);
      normalMatrix.getNormalMatrix(matrix);
      const { positions, normals, uvs, index: indexBuffer } = part0;
      const colors = buffer.colors;
      let cursor = buffer.cursor;
      for (let v = 0; v < part0.count; v += 1) {
        const s = indexBuffer ? indexBuffer[v] : v;
        const localX = center.x + (positions[s * 3] - center.x) * crown;
        const localY = center.y + (positions[s * 3 + 1] - center.y) * crown;
        const localZ = center.z + (positions[s * 3 + 2] - center.z) * crown;
        vertex.set(localX, localY, localZ).applyMatrix4(matrix);
        const at = cursor * 3;
        buffer.positions[at] = vertex.x;
        buffer.positions[at + 1] = vertex.y;
        buffer.positions[at + 2] = vertex.z;
        if (normals) {
          normal.set(normals[s * 3], normals[s * 3 + 1], normals[s * 3 + 2]).applyNormalMatrix(normalMatrix);
        } else {
          normal.set(0, 1, 0);
        }
        buffer.normals[at] = normal.x;
        buffer.normals[at + 1] = normal.y;
        buffer.normals[at + 2] = normal.z;
        const uvAt = cursor * 2;
        buffer.uvs[uvAt] = uvs ? uvs[s * 2] : 0;
        buffer.uvs[uvAt + 1] = uvs ? uvs[s * 2 + 1] : 0;
        const windAt = cursor * 2;
        wind[windAt] = propWindWeight(weight, positions[s * 3 + 1] + partLift, source.crownTop);
        wind[windAt + 1] = seed;
        if (colors) {
          colors[at] = tint.r;
          colors[at + 1] = tint.g;
          colors[at + 2] = tint.b;
        }
        cursor += 1;
      }
      buffer.cursor = cursor;
    });
  }

  const plans: PropBatchPlan[] = [];
  for (const key of order) {
    const buffer = buffers.get(key);
    if (!buffer) continue;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(buffer.positions, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(buffer.normals, 3));
    geometry.setAttribute("uv", new THREE.BufferAttribute(buffer.uvs, 2));
    geometry.setAttribute(PROP_WIND_ATTRIBUTE, new THREE.BufferAttribute(buffer.wind, 2));
    if (buffer.colors) geometry.setAttribute("color", new THREE.BufferAttribute(buffer.colors, 3));
    geometry.computeBoundingSphere();
    plans.push({
      key,
      color: buffer.color,
      emissive: buffer.emissive,
      vertexColors: buffer.colors !== null,
      geometry,
      triangles: buffer.positions.length / 9,
    });
  }
  return plans;
}