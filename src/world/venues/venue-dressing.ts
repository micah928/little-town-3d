import { seededRandom } from "../../core/random";
import type { Bridge, RiverDock, RiverSystem, TownProp, TownWorld } from "../types";
import type { WorldPoint2 } from "../coordinates";
import { distanceToPolyline, riverCenterAtX, riverDistance, riverNormalAtX } from "../river/river-geometry";
import { classifyVenues } from "./venue-classify";
import { venueProfile } from "./venue-profiles";
import type {
  LightingPreset,
  PavementPatch,
  PropPreset,
  SurfacePreset,
  VenueDressingPlan,
  VenueDressingStats,
  VenueLight,
  VenueSite,
} from "./venue-types";

export interface VenueDressingOptions {
  seed?: string;
  maxPatches?: number;
  maxProps?: number;
  maxLights?: number;
}
const MAX_PATCHES = 420;
const MAX_PROPS = 2600;
const MAX_LIGHTS = 64;

/** Clearance budgets, in metres. Every one of these answers a line in 13.10. */
const BUILDING_MARGIN = 0.9;
const ENTRANCE_MARGIN = 2.4;
const BRIDGE_MARGIN = 3.2;
const DOCK_MARGIN = 2.2;
const RIVER_MARGIN = 0.8;
const PROP_GAP = 1.3;

interface PropRule {
  kind: TownProp["kind"];
  weight: number;
  /** True for things that count as lighting points rather than furniture. */
  light?: boolean;
}

const PROP_TABLES: Record<PropPreset, PropRule[]> = {
  "market-front": [
    { kind: "lamp", weight: 3, light: true },
    { kind: "bench", weight: 3 },
    { kind: "crate", weight: 3 },
    { kind: "jar", weight: 2 },
    { kind: "basket", weight: 2 },
    { kind: "table", weight: 1 },
    { kind: "barrel", weight: 1 },
  ],
  "tea-front": [
    { kind: "table", weight: 3 },
    { kind: "bench", weight: 3 },
    { kind: "planter", weight: 2 },
    { kind: "jar", weight: 1 },
    { kind: "lamp", weight: 1, light: true },
  ],
  "residential-front": [
    { kind: "jar", weight: 3 },
    { kind: "planter", weight: 3 },
    { kind: "bench", weight: 2 },
    { kind: "bush", weight: 2 },
    { kind: "barrel", weight: 1 },
  ],
  "civic-front": [
    { kind: "planter", weight: 3 },
    { kind: "stone-lantern", weight: 2, light: true },
    { kind: "bench", weight: 2 },
    { kind: "signpost", weight: 1 },
  ],
  "temple-front": [
    { kind: "stone-lantern", weight: 3, light: true },
    { kind: "stone-stele", weight: 2 },
    { kind: "planter", weight: 2 },
    { kind: "bench", weight: 1 },
    { kind: "signpost", weight: 1 },
  ],
  "dock-work": [
    { kind: "crate", weight: 4 },
    { kind: "barrel", weight: 3 },
    { kind: "basket", weight: 2 },
    { kind: "plank", weight: 2 },
    { kind: "mooring-post", weight: 1 },
  ],
  "riverside-rest": [
    { kind: "bench", weight: 3 },
    { kind: "planter", weight: 2 },
    { kind: "bush", weight: 2 },
    { kind: "stone-lantern", weight: 1, light: true },
  ],
  none: [],
};

const PLANT_TABLES: Record<string, TownProp["kind"][]> = {
  "river-willow": ["willow", "willow", "willow", "reed", "bush"],
  "temple-pine": ["pine", "pine", "planter", "flower-bed"],
  "courtyard-bamboo": ["bamboo", "bamboo", "planter", "flower-bed"],
  "street-locust": ["tree", "tree", "bush"],
  "park-mixed": ["tree", "willow", "bush", "flower-bed", "flower-bed"],
  none: [],
};

const SURFACE_COLOR: Record<SurfacePreset, number> = {
  "stone-slab": 0,
  "irregular-slab": 1,
  "brick-paver": 2,
  "courtyard-paver": 3,
  "plaza-pattern": 4,
  "dock-deck": 5,
  "stone-step": 6,
  gutter: 8,
  "bare-earth": 7,
};

export function surfaceColorIndex(preset: SurfacePreset): number {
  return SURFACE_COLOR[preset];
}

/**
 * Turns every classified venue into paving, planting, furniture and a handful
 * of lamp positions. Deterministic: the same world seed always dresses the
 * same street the same way, and navigation is never blocked.
 */
export function planVenueDressing(world: TownWorld, options: VenueDressingOptions = {}): VenueDressingPlan {
  const seed = options.seed ?? world.seed;
  const maxPatches = options.maxPatches ?? MAX_PATCHES;
  const maxProps = options.maxProps ?? MAX_PROPS;
  const maxLights = options.maxLights ?? MAX_LIGHTS;

  const venues = classifyVenues(world);
  const obstacles = new ObstacleField(world);
  const grid = new PlacementGrid(PROP_GAP);
  const patches: PavementPatch[] = [];
  const props: TownProp[] = [];
  const lights: VenueLight[] = [];
  let rejected = 0;
  let seq = 0;
  let stairSets = 0;
  const bankLights: VenueLight[] = [];
  const STAIR_LIMIT = 6;

  const addProp = (kind: TownProp["kind"], x: number, z: number, rotation: number, scale: number, variant: number, lightPreset?: LightingPreset) => {
    if (props.length >= maxProps) return false;
    if (!obstacles.clear(x, z, 0.35)) {
      rejected += 1;
      return false;
    }
    if (grid.taken(x, z)) {
      rejected += 1;
      return false;
    }
    grid.add(x, z);
    props.push({
      id: `vprop-${(seq++).toString().padStart(4, "0")}`,
      kind,
      position: { x: round(x, 3), y: 0, z: round(z, 3) },
      rotation: round(rotation, 3),
      scale: round(scale, 3),
      variant,
    });
    if (lightPreset && lights.length < maxLights) {
      lights.push({ x: round(x, 3), y: kind === "lamp" ? 2.55 : 1.15, z: round(z, 3), preset: lightPreset });
    }
    return true;
  };

  // A patch is a slab, not a planter: check its inner corners instead of the
  // whole footprint circle, otherwise every courtyard bigger than a doorway is
  // rejected by the building that encloses it.
  const addPatch = (patch: PavementPatch) => {
    if (patches.length >= maxPatches) return;
    const cosR = Math.cos(patch.rotation);
    const sinR = Math.sin(patch.rotation);
    const hw = Math.max(0.6, patch.width / 2 - 0.7);
    const hd = Math.max(0.6, patch.depth / 2 - 0.7);
    for (const [sx, sz] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      const x = patch.x + cosR * (sx * hw) - sinR * (sz * hd);
      const z = patch.z + sinR * (sx * hw) + cosR * (sz * hd);
      if (!obstacles.clearGround(x, z, 0.3)) return;
    }
    patches.push(patch);
  };

  for (const venue of venues) {
    const profile = venueProfile(venue.kind);
    const rng = seededRandom(`${seed}:venue:${venue.id}`);
    const cos = Math.cos(venue.rotation);
    const sin = Math.sin(venue.rotation);
    const at = (t: number, offset: number) => ({
      x: venue.center.x + cos * t - sin * offset,
      z: venue.center.z + sin * t + cos * offset,
    });

    dressSurface(profile.surfacePreset, venue, at, addPatch);

    // Along-street dressing: furniture just outside the kerb, plants behind it.
    if (venue.roadId) {
      const half = venue.length / 2;
      const sides = [1, -1];
      for (const side of sides) {
        const furnitureOffset = (venue.width / 2 + 0.85) * side;
        const plantOffset = (venue.width / 2 + 1.75) * side;
        const furnitureStep = 4 + 5 * (1 - profile.decorationDensity);
        const plantStep = 5 + 6 * (1 - profile.vegetationDensity);
        for (let t = -half + 3.5; t <= half - 3.5; t += furnitureStep) {
          if (rng() > profile.decorationDensity) continue;
          const rule = pickRule(PROP_TABLES[profile.propPreset], rng);
          if (!rule) continue;
          const point = at(t + (rng() - 0.5) * 1.4, furnitureOffset + (rng() - 0.5) * 0.5);
          const facing = venue.rotation + (side > 0 ? Math.PI : 0);
          addProp(rule.kind, point.x, point.z, facing + (rng() - 0.5) * 0.3, 0.9 + rng() * 0.25, Math.floor(rng() * 4), rule.light ? profile.lightingPreset : undefined);
        }
        if (profile.landscapePreset === "none" || profile.vegetationDensity <= 0) continue;
        for (let t = -half + 4; t <= half - 4; t += plantStep) {
          if (rng() > profile.vegetationDensity) continue;
          const kind = pickPlant(PLANT_TABLES[profile.landscapePreset], rng);
          if (!kind) continue;
          const offset = kind === "reed" ? plantOffset + 1.4 : plantOffset;
          const point = at(t + (rng() - 0.5) * 2, offset + (rng() - 0.5) * 0.6);
          addProp(kind, point.x, point.z, rng() * Math.PI * 2, 0.85 + rng() * 0.4, Math.floor(rng() * 4));
        }
      }
    } else {
      // Yards and quays: a ring of furniture around the venue centre.
      const ring = Math.min(venue.length, venue.width) * 0.32;
      const count = Math.round(4 + profile.decorationDensity * 6);
      for (let i = 0; i < count; i += 1) {
        const angle = (i / count) * Math.PI * 2 + rng() * 0.4;
        const radius = ring * (0.7 + rng() * 0.6);
        const x = venue.center.x + Math.cos(angle) * radius;
        const z = venue.center.z + Math.sin(angle) * radius;
        const rule = pickRule(PROP_TABLES[profile.propPreset], rng);
        if (rule) addProp(rule.kind, x, z, angle + Math.PI / 2, 0.9 + rng() * 0.2, Math.floor(rng() * 4), rule.light ? profile.lightingPreset : undefined);
        if (profile.vegetationDensity > 0 && i % 2 === 0) {
          const plant = pickPlant(PLANT_TABLES[profile.landscapePreset], rng);
          if (plant) {
            addProp(plant, venue.center.x + Math.cos(angle + 0.6) * radius * 1.15, venue.center.z + Math.sin(angle + 0.6) * radius * 1.15, rng() * Math.PI * 2, 0.85 + rng() * 0.4, Math.floor(rng() * 4));
          }
        }
      }
      // Twin lamps flanking a civic or temple entrance.
      if (profile.lightingPreset !== "none" && (venue.kind === "temple-court" || venue.kind === "yamen-front" || venue.kind === "school-court")) {
        const flank = Math.min(5.5, venue.length * 0.35);
        for (const side of [1, -1]) {
          const point = at(side * flank, 0);
          addProp("stone-lantern", point.x, point.z, venue.rotation, 1.1, 1, profile.lightingPreset);
        }
      }
      // Mansion gardens get a rockery and flower beds, not only benches.
      if (venue.kind === "mansion-court" && venue.buildingId) {
        const mansion = world.buildings.find((building) => building.id === venue.buildingId);
        if (mansion) {
          const mx = mansion.entrance.x - mansion.position.x;
          const mz = mansion.entrance.z - mansion.position.z;
          const span = Math.hypot(mx, mz) || 1;
          const nx = mx / span;
          const nz = mz / span;
          const across = { x: -nz, z: nx };
          const rockSpots: Array<[number, number]> = [
            [3.0, 2.0],
            [-3.0, 2.0],
            [3.6, 1.2],
            [-3.6, 1.2],
          ];
          for (const [sideways, forward] of rockSpots) {
            const point = {
              x: mansion.entrance.x + nx * forward + across.x * sideways,
              z: mansion.entrance.z + nz * forward + across.z * sideways,
            };
            if (addProp("rockery", point.x, point.z, mansion.rotation, 1, 0)) break;
          }
          for (const side of [1, -1]) {
            const point = {
              x: mansion.entrance.x + nx * 1.4 + across.x * side * 4.6,
              z: mansion.entrance.z + nz * 1.4 + across.z * side * 4.6,
            };
            addProp("flower-bed", point.x, point.z, mansion.rotation, 1, 0);
          }
        }
      }
      // A quay is a working yard: goods stand in rows along the mooring edge.
      if (venue.kind === "dock-yard") {
        const halfLength = venue.length / 2;
        for (let t = -halfLength + 4; t <= halfLength - 4; t += 6) {
          for (const side of [1, -1]) {
            const point = at(t, (venue.width / 2 - 1.2) * side);
            addProp(side > 0 ? "crate" : "barrel", point.x, point.z, venue.rotation, 1, 0);
          }
        }
      }
      // A temple courtyard gets its own furniture: a censer on the axis and a
      // pair of steles, so it is not just paving with a few pines on it.
      if (venue.kind === "temple-court" && venue.buildingId) {
        // The hall covers its own footprint, so the court furniture belongs on
        // the approach to the entrance, not at the centre of the hall.
        const hall = world.buildings.find((building) => building.id === venue.buildingId);
        if (hall) {
          const dx = hall.entrance.x - hall.position.x;
          const dz = hall.entrance.z - hall.position.z;
          const span = Math.hypot(dx, dz) || 1;
          const nx = dx / span;
          const nz = dz / span;
          const across = { x: -nz, z: nx };
          // The approach itself is roadway, so the censer stands just beside
          // it, clear of the entrance and of the walking line.
          const burnerSpots: Array<[number, number]> = [
            [2.7, 0.7],
            [-2.7, 0.7],
            [2.6, 1.4],
            [-2.6, 1.4],
          ];
          for (const [sideways, forward] of burnerSpots) {
            const burner = {
              x: hall.entrance.x + nx * forward + across.x * sideways,
              z: hall.entrance.z + nz * forward + across.z * sideways,
            };
            if (addProp("incense-burner", burner.x, burner.z, hall.rotation + Math.PI, 1.1, 0)) break;
          }
          for (const side of [1, -1]) {
            const point = {
              x: hall.entrance.x + across.x * side * 4.0 + nx * 2.1,
              z: hall.entrance.z + across.z * side * 4.0 + nz * 2.1,
            };
            addProp("stone-stele", point.x, point.z, hall.rotation + Math.PI, 1, side > 0 ? 1 : 2);
          }
        }
      }
    }

    // 滨河亲水台阶: one stone stair per riverside walk, stepping from the coping
    // down into the water. The obstacle field rejects anything this close to the
    // channel, which is exactly where a stair has to stand, so it is pushed
    // directly instead of through addProp.
    if (venue.kind === "riverside-walk" && world.river && stairSets < STAIR_LIMIT && props.length < maxProps) {
      const river = world.river;
      const first = river.centerline[0];
      const last = river.centerline[river.centerline.length - 1];
      const x = Math.max(Math.min(first.x, last.x), Math.min(Math.max(first.x, last.x), venue.center.x));
      const centre = riverCenterAtX(river, x);
      const normal = riverNormalAtX(river, x);
      const side = Math.sign(venue.center.z - centre.z) || 1;
      const bankDistance = river.width / 2 + 0.45;
      const stairX = centre.x + normal.x * side * bankDistance;
      const stairZ = centre.z + normal.z * side * bankDistance;
      props.push({
        id: `vprop-${(seq++).toString().padStart(4, "0")}`,
        kind: "water-stairs",
        position: { x: round(stairX, 3), y: 0, z: round(stairZ, 3) },
        rotation: round(Math.atan2(-normal.x * side, -normal.z * side), 3),
        scale: 1,
        variant: 0,
      });
      // A pair of lamps on the coping: at night each one leaves a strip of
      // light on the water, which is the only reflection the river gets.
      const tangentX = -normal.z;
      const tangentZ = normal.x;
      for (const along of [1, -1]) {
        const lampX = stairX + tangentX * along * 2.6 + normal.x * side * 0.6;
        const lampZ = stairZ + tangentZ * along * 2.6 + normal.z * side * 0.6;
        if (props.length >= maxProps) break;
        props.push({
          id: `vprop-${(seq++).toString().padStart(4, "0")}`,
          kind: "stone-lantern",
          position: { x: round(lampX, 3), y: 0, z: round(lampZ, 3) },
          rotation: round(Math.atan2(-normal.x * side, -normal.z * side), 3),
          scale: 1.1,
          variant: 1,
        });
        bankLights.push({ x: round(lampX, 3), y: 1.15, z: round(lampZ, 3), preset: "dock-lamps" });
      }
      stairSets += 1;
    }
  }

  // Bank lamps are the only lights the river can reflect, so they keep their
  // slots even when a larger town has already filled the cap with street lamps.
  if (bankLights.length > 0) {
    lights.length = Math.min(lights.length, Math.max(0, maxLights - bankLights.length));
    lights.push(...bankLights);
  }

  const stats: VenueDressingStats = {
    venues: venues.length,
    patches: patches.length,
    props: props.length,
    plants: props.filter((prop) => isPlant(prop.kind)).length,
    lights: lights.length,
    rejected,
  };
  return { venues, patches, props, lights, stats };
}

/** Everything a dressed venue must not intersect. */
class ObstacleField {
  private readonly buildings: TownWorld["buildings"];
  private readonly entrances: { x: number; z: number }[];
  private readonly bridges: Bridge[];
  private readonly docks: RiverDock[];
  private readonly river: RiverSystem | undefined;
  /** Trees and stalls the generator already placed: dressing goes around them. */
  private readonly existing: { x: number; z: number; radius: number }[];
  /** Carriageways stay clear: a bench in the middle of the street blocks the town. */
  private readonly roads: { points: WorldPoint2[]; half: number }[];
  private readonly halfWidth: number;
  private readonly halfDepth: number;

  constructor(world: TownWorld) {
    this.buildings = world.buildings;
    this.entrances = world.buildings.map((building) => ({ x: building.entrance.x, z: building.entrance.z }));
    this.bridges = world.bridges ?? [];
    this.docks = world.docks ?? [];
    this.river = world.river;
    this.existing = world.props
      .filter((prop) => prop.kind !== "boat" && prop.kind !== "plank")
      .map((prop) => ({ x: prop.position.x, z: prop.position.z, radius: 0.55 * prop.scale }));
    this.roads = world.roads.edges
      .filter((edge) => edge.points.length >= 2)
      .map((edge) => ({ points: edge.points, half: Math.max(1.2, edge.width / 2 - 0.4) }));
    this.halfWidth = world.config.width / 2 - 1.2;
    this.halfDepth = world.config.depth / 2 - 1.2;
  }

  /**
   * Pavement only has to stay out of the water, the bridges and the quays.
   * It is allowed to run up to a wall or under a bench — that is what paving does.
   */
  clearGround(x: number, z: number, radius: number): boolean {
    if (Math.abs(x) > this.halfWidth || Math.abs(z) > this.halfDepth) return false;
    for (const bridge of this.bridges) {
      if (distanceToSegment(x, z, bridge.start, bridge.end) < bridge.deckWidth / 2 + 1 + radius) return false;
    }
    for (const dock of this.docks) {
      const dx = x - dock.position.x;
      const dz = z - dock.position.z;
      const cos = Math.cos(-dock.rotation);
      const sin = Math.sin(-dock.rotation);
      const localX = dx * cos - dz * sin;
      const localZ = dx * sin + dz * cos;
      if (Math.abs(localX) < dock.width / 2 + radius && Math.abs(localZ) < 4 + radius) return false;
    }
    if (this.river) {
      if (riverDistance(this.river, { x, z }) < this.river.width / 2 + 0.2 + radius) return false;
    }
    return true;
  }

  clear(x: number, z: number, radius: number): boolean {
    if (Math.abs(x) > this.halfWidth || Math.abs(z) > this.halfDepth) return false;
    for (const prop of this.existing) {
      if (Math.hypot(x - prop.x, z - prop.z) < radius + prop.radius) return false;
    }
    for (const road of this.roads) {
      if (distanceToPolyline({ x, z }, road.points) < road.half + radius) return false;
    }
    for (const building of this.buildings) {
      if (insideRotatedRect(x, z, building, radius + BUILDING_MARGIN)) return false;
    }
    for (const entrance of this.entrances) {
      if (Math.hypot(x - entrance.x, z - entrance.z) < ENTRANCE_MARGIN + radius) return false;
    }
    for (const bridge of this.bridges) {
      if (distanceToSegment(x, z, bridge.start, bridge.end) < bridge.deckWidth / 2 + BRIDGE_MARGIN + radius) return false;
    }
    for (const dock of this.docks) {
      const dx = x - dock.position.x;
      const dz = z - dock.position.z;
      const cos = Math.cos(-dock.rotation);
      const sin = Math.sin(-dock.rotation);
      const localX = dx * cos - dz * sin;
      const localZ = dx * sin + dz * cos;
      if (Math.abs(localX) < dock.width / 2 + DOCK_MARGIN + radius && Math.abs(localZ) < 4 + DOCK_MARGIN + radius) return false;
    }
    if (this.river) {
      if (riverDistance(this.river, { x, z }) < this.river.width / 2 + RIVER_MARGIN + radius) return false;
    }
    return true;
  }
}

function dressSurface(
  preset: SurfacePreset,
  venue: VenueSite,
  at: (t: number, offset: number) => { x: number; z: number },
  addPatch: (patch: PavementPatch) => void
): void {
  if (preset === "bare-earth") return;
  // A mesh rotated by -bearing points its local +x down the street, so the
  // patch length goes in width and the kerb width in depth.
  const rotation = round(-venue.rotation, 4);
  if (venue.roadId) {
    const kerb = Math.min(2.6, Math.max(1.2, venue.width * 0.22));
    const length = Math.min(16, Math.max(8, venue.length * 0.55));
    // A 4 m break between slabs read as bare dirt; 1.6 m reads as joints.
    const step = length + 1.6;
    for (const side of [1, -1]) {
      for (let t = -venue.length / 2 + length / 2 + 2; t <= venue.length / 2 - length / 2 - 2 + 0.01; t += step) {
        const point = at(t, (venue.width / 2 + kerb / 2 + 0.1) * side);
        addPatch({ x: round(point.x, 3), z: round(point.z, 3), rotation, width: round(length, 3), depth: round(kerb, 3), preset });
      }
      // A gutter strip hugs the kerb, so the pavement has a finished edge and
      // the street has a line where rainwater would run.
      for (let t = -venue.length / 2 + 9; t <= venue.length / 2 - 9 + 0.01; t += 18) {
        // Inside the carriageway edge, not under the pavement slab.
        const point = at(t, (venue.width / 2 - 0.45) * side);
        addPatch({ x: round(point.x, 3), z: round(point.z, 3), rotation, width: 17.6, depth: 0.7, preset: "gutter" });
      }
    }
    return;
  }
  const width = Math.min(18, Math.max(6, venue.length * 0.8));
  const depth = Math.min(14, Math.max(5, venue.width * 0.8));
  const point = at(0, venue.kind === "dock-yard" ? 0 : -Math.min(4, depth * 0.3));
  addPatch({ x: round(point.x, 3), z: round(point.z, 3), rotation, width: round(width, 3), depth: round(depth, 3), preset });
}

class PlacementGrid {
  private readonly cells = new Map<string, { x: number; z: number }[]>();
  private readonly gap: number;

  constructor(gap: number) {
    this.gap = gap;
  }

  taken(x: number, z: number): boolean {
    const cx = Math.round(x / 2);
    const cz = Math.round(z / 2);
    for (let ix = cx - 1; ix <= cx + 1; ix += 1) {
      for (let iz = cz - 1; iz <= cz + 1; iz += 1) {
        const bucket = this.cells.get(`${ix}:${iz}`);
        if (!bucket) continue;
        for (const point of bucket) {
          if (Math.hypot(x - point.x, z - point.z) < this.gap) return true;
        }
      }
    }
    return false;
  }

  add(x: number, z: number): void {
    const key = `${Math.round(x / 2)}:${Math.round(z / 2)}`;
    const bucket = this.cells.get(key);
    if (bucket) bucket.push({ x, z });
    else this.cells.set(key, [{ x, z }]);
  }
}

function pickRule(rules: PropRule[], rng: () => number): PropRule | null {
  if (rules.length === 0) return null;
  const total = rules.reduce((sum, rule) => sum + rule.weight, 0);
  let roll = rng() * total;
  for (const rule of rules) {
    roll -= rule.weight;
    if (roll <= 0) return rule;
  }
  return rules[rules.length - 1];
}

function pickPlant(kinds: TownProp["kind"][], rng: () => number): TownProp["kind"] | null {
  if (kinds.length === 0) return null;
  return kinds[Math.min(kinds.length - 1, Math.floor(rng() * kinds.length))];
}

export function isPlant(kind: TownProp["kind"]): boolean {
  return kind === "tree" || kind === "bush" || kind === "reed" || kind === "willow" || kind === "pine" || kind === "bamboo" || kind === "flower-bed";
}

export function insideRotatedRect(
  x: number,
  z: number,
  building: { position: { x: number; z: number }; rotation: number; width: number; depth: number },
  margin = 0
): boolean {
  const dx = x - building.position.x;
  const dz = z - building.position.z;
  const cos = Math.cos(-building.rotation);
  const sin = Math.sin(-building.rotation);
  const localX = dx * cos - dz * sin;
  const localZ = dx * sin + dz * cos;
  return Math.abs(localX) <= building.width / 2 + margin && Math.abs(localZ) <= building.depth / 2 + margin;
}

export function distanceToSegment(
  x: number,
  z: number,
  a: { x: number; z: number },
  b: { x: number; z: number }
): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lengthSq = dx * dx + dz * dz;
  if (lengthSq === 0) return Math.hypot(x - a.x, z - a.z);
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lengthSq));
  return Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t));
}

function round(value: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}
