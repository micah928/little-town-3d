import type { Building, BuildingType, HistoricalBuildingData } from "../types";
import type { Parcel } from "../types";
import type { TownConfig } from "../config";
import type { HistoricalArchetype } from "../../data/styles/northern-song/architecture-config";
import {
  ARCHETYPE_RULES,
  TIMBER_SYSTEM,
  archetypeMaterials,
} from "../../data/styles/northern-song/architecture-config";
import type { MaterialPalette } from "../../data/styles/northern-song/material-config";
import { NORTHERN_SONG_MATERIALS } from "../../data/styles/northern-song/material-config";
import { seededRandom } from "../../core/random";
import type { FrontageParcel } from "../historical-streets/historical-parcel-generator";
import type { CompoundTier } from "../types/compound-massing";
import { buildCompoundMassing } from "./compound-massing-generator";
import { floorUsesFor } from "../riverfront/floor-uses";
import { cappedEavesDepth } from "../../data/styles/northern-song/street-config";

export interface Footprint {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface PlacedFootprint {
  center: { x: number; y: number; z: number };
  footprint: Footprint;
  rotation: number;
}

/**
 * Target composition for the whole town. The brief's counts are floors, so the
 * bag is filled up front and drawn down deterministically; rolling per parcel
 * instead let houses dilute the market street and no 酒楼 ever appeared.
 */
export const ARCHETYPE_TARGET: Record<HistoricalArchetype, number> = {
  house: 22,
  storefront: 18,
  restaurant: 3,
  teahouse: 5,
  inn: 2,
  pharmacy: 4,
  workshop: 5,
  warehouse: 3,
  "courtyard-mansion": 3,
  yamen: 1,
  school: 1,
  temple: 1,
};

export const MAX_HISTORICAL_BUILDINGS = 76;

/** Which kinds may stand on which block. A house never fronts the market street. */
/** Public buildings whose storeys carry a real civic programme. */
const CIVIC_ARCHETYPES = new Set<HistoricalArchetype>(["yamen", "school", "temple"]);

const ZONE_ALLOWED: Record<Parcel["zone"], HistoricalArchetype[]> = {
  residential: ["house", "workshop", "storefront", "teahouse", "pharmacy", "courtyard-mansion"],
  mixed: ["storefront", "house", "restaurant", "teahouse", "inn", "pharmacy", "workshop", "warehouse"],
  commercial: ["storefront", "restaurant", "teahouse", "inn", "pharmacy", "workshop", "warehouse"],
  civic: ["inn", "teahouse", "pharmacy", "workshop", "house", "yamen", "school", "temple"],
  office: ["inn", "teahouse", "pharmacy", "workshop", "storefront", "yamen", "school", "temple"],
  park: ["courtyard-mansion"],
};

/** Scarce landmark kinds claim the busiest frontages first. */
const BAG_ORDER: HistoricalArchetype[] = [
  "restaurant",
  "teahouse",
  "inn",
  "pharmacy",
  "storefront",
  "workshop",
  "warehouse",
  "house",
];

/**
 * How many buildings a town may hold. Stage 6 fits the 240 x 200 brief's 76;
 * Stage 7 raises the ceiling and scales the commercial bag with it so a bigger
 * map does not stay mostly empty.
 */
export interface BuildingBudget {
  /** Hard ceiling on buildings in this town. */
  total: number;
}

/** Kinds whose count is a property of the city, not of its size. */
const FIXED_TARGETS = new Set<HistoricalArchetype>(["yamen", "school", "temple", "courtyard-mansion"]);

function scaledTargets(scale: number): Record<HistoricalArchetype, number> {
  const targets = { ...ARCHETYPE_TARGET };
  if (scale === 1) return targets;
  for (const key of Object.keys(targets) as HistoricalArchetype[]) {
    if (!FIXED_TARGETS.has(key)) targets[key] = Math.max(1, Math.round(ARCHETYPE_TARGET[key] * scale));
  }
  return targets;
}

function scaledFillCaps(scale: number): Record<HistoricalArchetype, number> {
  const caps = { ...FILL_CAP };
  if (scale === 1) return caps;
  for (const key of Object.keys(caps) as HistoricalArchetype[]) {
    if (caps[key] > 0) caps[key] = Math.max(1, Math.round(FILL_CAP[key] * scale));
  }
  return caps;
}

/**
 * Fill a parcel with one parametric building: the footprint hugs the street the
 * parcel fronts, and every dimension comes from the archetype rule, never from
 * a hand-placed constant.
 */
export function generateHistoricalBuildings(
  config: TownConfig,
  parcels: FrontageParcel[],
  palette: MaterialPalette = NORTHERN_SONG_MATERIALS,
  budget?: BuildingBudget
): Building[] {
  const rng = seededRandom(`${config.seed}:northern-song:architecture`);
  const buildings: Building[] = [];
  let seq = 0;

  const limit = budget?.total ?? MAX_HISTORICAL_BUILDINGS;
  const scale = budget ? Math.max(1, limit / MAX_HISTORICAL_BUILDINGS) : 1;
  const targets = scaledTargets(scale);
  const fillCaps = scaledFillCaps(scale);

  const bag: HistoricalArchetype[] = [];
  for (const archetype of BAG_ORDER) {
    for (let i = 0; i < targets[archetype]; i++) bag.push(archetype);
  }

  const ordered = [...parcels].sort((a, b) => priority(b) - priority(a));
  const used = new Set<string>();

  const build = (
    entry: FrontageParcel,
    archetype: HistoricalArchetype,
    options: {
      gap?: number;
      floors?: [number, number];
      economyEnabled?: boolean;
      compoundTier?: CompoundTier;
      fill?: boolean;
    } = {}
  ): boolean => {
    if (buildings.length >= limit) return false;
    const parcel = entry.parcel;
    const rule = ARCHETYPE_RULES[archetype];
    const placed = placeOnFrontage(parcel, entry.side, rule, rng, parcel.setback, options.gap ?? 0.8, options.fill);

    if (!placed) return false;

    const [minFloors, maxFloors] = options.floors ?? rule.floors;
    const floors = minFloors + Math.floor(rng() * (maxFloors - minFloors + 1));
    const roofForm = rule.roof[Math.floor(rng() * rule.roof.length)];
    const pitch =
      TIMBER_SYSTEM.roofPitch[0] + rng() * (TIMBER_SYSTEM.roofPitch[1] - TIMBER_SYSTEM.roofPitch[0]);
    // 样式区间只给「想要的挑出」，真正落位的是按街宽封顶后的值（比值上限 0.20、
    // 绝对挑出下限 1.0 m）。街类来自地块临街的那条路，没有就按全局中位街宽。
    const styleEavesDepth =
      TIMBER_SYSTEM.eavesDepth[0] + rng() * (TIMBER_SYSTEM.eavesDepth[1] - TIMBER_SYSTEM.eavesDepth[0]);
    const eavesDepth = round(cappedEavesDepth(entry.streetClass, styleEavesDepth, roofForm), 3);
    const columnSpacing =
      TIMBER_SYSTEM.columnSpacing[0] +
      rng() * (TIMBER_SYSTEM.columnSpacing[1] - TIMBER_SYSTEM.columnSpacing[0]);
    const materials = archetypeMaterials(archetype, palette);
    const compoundMassing = buildCompoundMassing({
      archetype,
      width: round(placed.width, 3),
      depth: round(placed.depth, 3),
      floors,
      lotArea: parcel.area,
      tier: options.compoundTier,
    });

    const historical: HistoricalBuildingData = {
      archetype,
      roof: {
        form: roofForm,
        pitch,
        eavesDepth,
        tileStyle: "青灰筒瓦",
      },
      structure: {
        material: rule.materials.timber === "dark" ? "深褐木构" : "暖木构",
        columnSpacing: round(columnSpacing, 3),
        timberColor: materials.timber,
      },
      facade: {
        wallMaterial: materials.wall,
        storefrontEnabled: rule.storefront,
        signboardEnabled: rule.signboard,
      },
      frontageRoadId: parcel.frontageRoadId ?? null,
      frontageSide: entry.side,
      courtyard: rule.courtyard,
      riverfront: entry.riverfront,
      bridgehead: entry.bridgehead,
      economyEnabled: options.economyEnabled ?? true,
      floorUses: entry.riverfront || CIVIC_ARCHETYPES.has(archetype) ? floorUsesFor(archetype, floors) : undefined,
      compound: compoundMassing ?? undefined,
    };

    const building: Building = {
      id: `bldg-${(seq++).toString().padStart(4, "0")}`,
      parcelId: parcel.id,
      blockId: parcel.blockId,
      zone: parcel.zone,
      type: legacyType(archetype),
      position: placed.center,
      width: round(placed.width, 3),
      depth: round(placed.depth, 3),
      height: round(floors * TIMBER_SYSTEM.floorHeight, 3),
      floors,
      rotation: placed.rotation,
      roofType: roofForm === "lean-to" || roofForm === "overhang" ? "gabled" : roofForm === "hip" ? "gabled" : "gabled",
      colorVariant: Math.floor(rng() * 4),
      entrance: { x: round(placed.entrance.x, 3), y: 0, z: round(placed.entrance.z, 3) },
      footprintArea: round(placed.width * placed.depth, 3),
      historical,
    };

    parcel.buildingId = building.id;
    buildings.push(building);
    used.add(parcel.id);
    return true;
  };

  // Pass R: the river row is the city's public face to the water, and the brief
  // asks for a rhythm rather than thirteen variations of one shop. Lots are
  // taken in spatial order along the bank and each draws a place in the
  // sequence: small shop, larger shop, teahouse, restaurant, shop, inn.
  // Shopfronts run full width so the wall continues from lot to lot, and the
  // row skips the density roll entirely. Heights stay low like a Song street:
  // one and two storeys carry the whole row, and exactly one building — the
  // first restaurant — rises to four storeys as the accent you see from the
  // water. The bridge feet stay at two so the arc of the bridge, not the shop,
  // owns the silhouette. Seven shops trade; the rest stay scenic fronts until
  // the town has the working-age population to staff them.
  const RIVERFRONT_BUSINESSES = 7;
  const RIVER_RHYTHM: ReadonlyArray<{ archetype: HistoricalArchetype; floors: number }> = [
    { archetype: "storefront", floors: 1 },
    { archetype: "storefront", floors: 2 },
    { archetype: "teahouse", floors: 2 },
    { archetype: "restaurant", floors: 4 },
    { archetype: "storefront", floors: 2 },
    { archetype: "inn", floors: 2 },
  ];
  const BRIDGE_SILHOUETTE_FLOORS = 2;
  let riverfrontIndex = 0;
  let bridgeheadIndex = 0;
  let riverfrontBusinesses = 0;
  let tallRestaurantTaken = false;
  const buildRiverfront = (
    entry: FrontageParcel,
    archetype: HistoricalArchetype,
    floors: number
  ): boolean => {
    const economyEnabled = riverfrontBusinesses < RIVERFRONT_BUSINESSES;
    if (!build(entry, archetype, { gap: 0.08, floors: [floors, floors], economyEnabled, fill: true })) return false;
    if (economyEnabled) riverfrontBusinesses += 1;
    return true;
  };
  const riverRow = ordered
    .filter((entry) => entry.riverfront && !used.has(entry.parcel.id))
    .sort((a, b) => a.parcel.center.x - b.parcel.center.x);
  for (const entry of riverRow) {
    if (buildings.length >= limit) break;
    const step = RIVER_RHYTHM[riverfrontIndex % RIVER_RHYTHM.length];
    riverfrontIndex += 1;
    if (entry.bridgehead) {
      // 酒楼 and 茶楼 face each other across the bridge foot, both held down
      // to the street line so the bridge silhouette is the tall thing here.
      bridgeheadIndex += 1;
      const archetype: HistoricalArchetype = bridgeheadIndex % 2 === 0 ? "restaurant" : "teahouse";
      if (buildRiverfront(entry, archetype, BRIDGE_SILHOUETTE_FLOORS)) continue;
    }
    // Only the first 酒楼 climbs to four storeys; every other riverfront
    // building stays at the street line, because a second tall one turns the
    // row into a block of flats.
    let stepFloors = step.floors;
    if (stepFloors >= 3) {
      if (step.archetype === "restaurant" && !tallRestaurantTaken) tallRestaurantTaken = true;
      else stepFloors = 2;
    }
    if (buildRiverfront(entry, step.archetype, stepFloors)) continue;
    // A four-storey 酒楼 needs a wide lot; step down rather than leave a hole.
    if (buildRiverfront(entry, "teahouse", Math.min(stepFloors, 2))) continue;
    buildRiverfront(entry, "storefront", Math.min(stepFloors, 2));
  }

  // Pass 0: reserved landmark lots always get their building, whatever the
  // density roll says. The city needs exactly one yamen, temple and school, and
  // the mansions are ranked once here so the largest lot earns the largest
  // programme instead of every mansion drawing the same layout.
  const mansions = ordered
    .filter((entry) => entry.landmark === "courtyard-mansion")
    .sort((a, b) => b.parcel.area - a.parcel.area);
  const mansionTiers = new Map<string, CompoundTier>();
  const MANSION_ORDER: readonly CompoundTier[] = ["large", "medium", "small"];
  mansions.forEach((entry, index) => mansionTiers.set(entry.parcel.id, MANSION_ORDER[Math.min(index, MANSION_ORDER.length - 1)]));
  for (const entry of ordered) {
    if (!entry.landmark) continue;
    build(entry, entry.landmark, { compoundTier: mansionTiers.get(entry.parcel.id) });
  }

  // Pass 1: draw the typed bag down on the busiest frontages first.
  for (const entry of ordered) {
    if (buildings.length >= limit || bag.length === 0) break;
    if (used.has(entry.parcel.id)) continue;
    if (rng() > densityFor(priority(entry))) continue;
    const archetype = chooseArchetype(bag, entry.parcel, entry.side, targets);
    if (!archetype) continue;
    if (!build(entry, archetype)) continue;
    bag.splice(bag.indexOf(archetype), 1);
  }

  // Pass 2: a Bianjing street has no gaps in its shop wall, so leftover
  // parcels get the cheapest compatible shell under the brief's counts.
  for (const entry of ordered) {
    if (buildings.length >= limit) break;
    if (used.has(entry.parcel.id)) continue;
    for (const archetype of FILL_ORDER) {
      if (!ZONE_ALLOWED[entry.parcel.zone].includes(archetype)) continue;
      if (countOf(buildings, archetype) >= fillCaps[archetype]) continue;
      if (build(entry, archetype)) break;
    }
  }

  return buildings;
}

/** Fill pass archetypes, cheapest shell first, with the brief's ceilings. */
const FILL_ORDER: HistoricalArchetype[] = ["house", "storefront", "workshop"];

const FILL_CAP: Record<HistoricalArchetype, number> = {
  house: 26,
  storefront: 22,
  workshop: 7,
  restaurant: 0,
  teahouse: 0,
  inn: 0,
  pharmacy: 0,
  warehouse: 0,
  "courtyard-mansion": 0,
  yamen: 0,
  school: 0,
  temple: 0,
};

function countOf(buildings: Building[], archetype: HistoricalArchetype): number {
  let total = 0;
  for (const building of buildings) if (building.historical?.archetype === archetype) total += 1;
  return total;
}

/** Position a footprint against the parcel edge that faces the street. */
export function placeOnFrontage(
  parcel: Parcel,
  side: 0 | 1 | 2 | 3,
  rule: { width: [number, number]; depth: [number, number] },
  rng: () => number,
  setback = parcel.setback,
  gap = 0.8,
  fill = false
): (PlacedFootprint & { width: number; depth: number; entrance: { x: number; z: number } }) | null {
  const xs = parcel.polygon.map((p) => p.x);
  const zs = parcel.polygon.map((p) => p.z);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);

  const frontage = side === 0 || side === 2 ? maxX - minX : maxZ - minZ;
  const available = side === 0 || side === 2 ? maxZ - minZ : maxX - minX;
  if (frontage < 5.2 || available < 6.2) return null;

  // A riverfront shop fills its lot wall to wall: the row has to read as one
  // continuous frontage, so the brief's rhythm overrides the archetype width.
  const width = fill
    ? frontage - gap
    : Math.min(frontage - gap, rule.width[0] + rng() * (rule.width[1] - rule.width[0]));
  const depth = Math.min(available - setback - 0.8, rule.depth[0] + rng() * (rule.depth[1] - rule.depth[0]));
  if (width < 4.4 || depth < 4.4) return null;

  const midX = (minX + maxX) / 2;
  const midZ = (minZ + maxZ) / 2;
  let centerX = midX;
  let centerZ = midZ;
  let rotation = 0;
  let footprint: Footprint;

  if (side === 0) {
    centerZ = maxZ - setback - depth / 2;
    footprint = { minX: midX - width / 2, maxX: midX + width / 2, minZ: maxZ - setback - depth, maxZ: maxZ - setback };
  } else if (side === 2) {
    centerZ = minZ + setback + depth / 2;
    rotation = Math.PI;
    footprint = { minX: midX - width / 2, maxX: midX + width / 2, minZ: minZ + setback, maxZ: minZ + setback + depth };
  } else if (side === 1) {
    centerX = maxX - setback - depth / 2;
    rotation = Math.PI / 2;
    footprint = { minX: maxX - setback - depth, maxX: maxX - setback, minZ: midZ - width / 2, maxZ: midZ + width / 2 };
  } else {
    centerX = minX + setback + depth / 2;
    rotation = -Math.PI / 2;
    footprint = { minX: minX + setback, maxX: minX + setback + depth, minZ: midZ - width / 2, maxZ: midZ + width / 2 };
  }

  const entrance =
    side === 0
      ? { x: centerX, z: footprint.maxZ }
      : side === 2
        ? { x: centerX, z: footprint.minZ }
        : side === 1
          ? { x: footprint.maxX, z: centerZ }
          : { x: footprint.minX, z: centerZ };

  return {
    center: { x: round(centerX, 3), y: 0, z: round(centerZ, 3) },
    footprint: {
      minX: round(footprint.minX, 3),
      maxX: round(footprint.maxX, 3),
      minZ: round(footprint.minZ, 3),
      maxZ: round(footprint.maxZ, 3),
    },
    rotation,
    width,
    depth,
    entrance,
  };
}

/**
 * Spend the bag entry that is furthest behind its target share, so houses still
 * get built after the market street has taken its shops.
 */
function chooseArchetype(
  bag: HistoricalArchetype[],
  parcel: Parcel,
  side: 0 | 1 | 2 | 3,
  targets: Record<HistoricalArchetype, number>
): HistoricalArchetype | null {
  let best: HistoricalArchetype | null = null;
  let bestScore = 0;
  for (const archetype of BAG_ORDER) {
    if (!ZONE_ALLOWED[parcel.zone].includes(archetype)) continue;
    if (!canPlace(parcel, side, ARCHETYPE_RULES[archetype])) continue;
    const remaining = bag.filter((entry) => entry === archetype).length;
    if (remaining === 0) continue;
    const score = remaining / (targets[archetype] || 1);
    if (score > bestScore + 1e-9) {
      bestScore = score;
      best = archetype;
    }
  }
  return best;
}

/** Cheap feasibility probe so a bag item is only spent where it actually fits. */
function canPlace(
  parcel: Parcel,
  side: 0 | 1 | 2 | 3,
  rule: { width: [number, number]; depth: [number, number] }
): boolean {
  const xs = parcel.polygon.map((p) => p.x);
  const zs = parcel.polygon.map((p) => p.z);
  const spanX = Math.max(...xs) - Math.min(...xs);
  const spanZ = Math.max(...zs) - Math.min(...zs);
  const frontage = side === 0 || side === 2 ? spanX : spanZ;
  const available = side === 0 || side === 2 ? spanZ : spanX;
  if (frontage < 5.2 || available < 6.2) return false;
  const width = Math.min(frontage - 0.8, rule.width[1]);
  const depth = Math.min(available - parcel.setback - 0.8, rule.depth[1]);
  return width >= 4.4 && depth >= 4.4;
}

function legacyType(archetype: HistoricalArchetype): BuildingType {
  if (archetype === "house" || archetype === "courtyard-mansion") return "house";
  if (archetype === "school") return "school";
  if (archetype === "yamen" || archetype === "temple") return "civic_center";
  return "shop";
}

function densityFor(priorityValue: number): number {
  return 0.72 + 0.26 * priorityValue;
}

/** Higher means "more worth building on": close to the bridge, on a busy street. */
function priority(entry: FrontageParcel): number {
  const frontageBonus = entry.frontage >= 8 ? 0.2 : entry.frontage >= 6.5 ? 0.1 : 0;
  return Math.min(1, frontageBonus + Math.min(1, entry.parcel.area / 260) * 0.4);
}

function round(v: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}
