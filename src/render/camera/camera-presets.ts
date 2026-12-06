import type { Building, Bridge, TownWorld } from "../../world/types";

/**
 * Stage 8.2's twelve authored viewpoints. The ids stay A-L because that is what
 * the boot parameter and the store already speak; everything the user reads is
 * the plain Chinese label, never a latin id or a number.
 */
export const CAMERA_PRESET_IDS = [
  "A",
  "B",
  "C",
  "D",
  "E",
  "F",
  "G",
  "H",
  "I",
  "J",
  "K",
  "L",
] as const;

export type CameraPresetId = (typeof CAMERA_PRESET_IDS)[number];

export type CameraPresetGroup = "overview" | "water" | "market" | "estate" | "lane";

export interface CameraPresetDefinition {
  id: CameraPresetId;
  /** Heavenly-stem label: the only identifier the UI ever shows. */
  stem: string;
  title: string;
  group: CameraPresetGroup;
  /** What the shot frames, used as the button tooltip. */
  hint: string;
}

/** Display order of the bands in the preset panel. */
export const CAMERA_PRESET_GROUPS: ReadonlyArray<{ id: CameraPresetGroup; label: string }> = [
  { id: "overview", label: "城郭全览" },
  { id: "water", label: "河桥舟航" },
  { id: "market", label: "市井烟火" },
  { id: "estate", label: "宅院官学" },
  { id: "lane", label: "巷陌人家" },
];

export const CAMERA_PRESETS: ReadonlyArray<CameraPresetDefinition> = [
  { id: "A", stem: "甲", title: "东京全图", group: "overview", hint: "俯瞰全城，汴河与街网尽收眼底" },
  { id: "B", stem: "乙", title: "虹桥飞跨", group: "water", hint: "编木拱桥侧影，桥上行人往来" },
  { id: "C", stem: "丙", title: "市廛烟火", group: "market", hint: "沿最热闹的商业主街平视" },
  { id: "D", stem: "丁", title: "汴河舟行", group: "water", hint: "河心低机位顺流望去" },
  { id: "E", stem: "戊", title: "桥头市集", group: "water", hint: "桥脚街口的摊棚与人流" },
  { id: "F", stem: "己", title: "酒肆茶坊", group: "market", hint: "楼店正立面，檐下招幌" },
  { id: "G", stem: "庚", title: "宅院庭深", group: "estate", hint: "越过院墙看进重进院落" },
  { id: "H", stem: "辛", title: "官署门庭", group: "estate", hint: "衙门大门与仪门" },
  { id: "I", stem: "壬", title: "学宫书声", group: "estate", hint: "学堂讲堂与院落" },
  { id: "J", stem: "癸", title: "梵刹塔影", group: "estate", hint: "寺塔高耸，塔身入画" },
  { id: "K", stem: "子", title: "码头货栈", group: "water", hint: "自水面看泊位与货栈" },
  { id: "L", stem: "丑", title: "巷陌人家", group: "lane", hint: "巷道尽头的民居院墙" },
];

/**
 * A resolved shot: the two points the camera rig needs plus the lens and the
 * polar framing it was authored with. Every field is finite even when the
 * anchor is missing, so a caller can always read the numbers; `available`
 * is what tells the UI not to offer the view.
 */
export interface CameraShot {
  available: boolean;
  position: [number, number, number];
  target: [number, number, number];
  /** Horizontal target-to-camera distance in metres. */
  distance: number;
  /** Vertical rise above the target in metres. */
  height: number;
  /** Camera yaw around the target in degrees; 0 puts the camera on the +Z side. */
  angle: number;
  fov: number;
}

interface Point2 {
  x: number;
  z: number;
}

const DEG = Math.PI / 180;
/** Keeps a framed camera inside the map so no view ends up staring at open ground. */
const EDGE_MARGIN = 4;
const r3 = (value: number): number => Math.round(value * 1000) / 1000;
const clamp = (value: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, value));
const clamp01 = (value: number): number => clamp(value, 0, 1);

function normalise(x: number, z: number): Point2 | null {
  const length = Math.hypot(x, z);
  if (!Number.isFinite(length) || length < 1e-6) return null;
  return { x: x / length, z: z / length };
}

function rotate(dir: Point2, degrees: number): Point2 {
  const rad = degrees * DEG;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return { x: dir.x * c - dir.z * s, z: dir.x * s + dir.z * c };
}

/** Distance at which a ray leaves the map, so a shot never frames from outside it. */
function fitDistance(anchor: Point2, dir: Point2, distance: number, bounds: TownWorld["bounds"]): number {
  const limit = (origin: number, step: number, lo: number, hi: number): number => {
    if (Math.abs(step) < 1e-6) return Number.POSITIVE_INFINITY;
    return ((step > 0 ? hi : lo) - origin) / step;
  };
  const room = Math.min(
    distance,
    limit(anchor.x, dir.x, bounds.minX + EDGE_MARGIN, bounds.maxX - EDGE_MARGIN),
    limit(anchor.z, dir.z, bounds.minZ + EDGE_MARGIN, bounds.maxZ - EDGE_MARGIN),
  );
  return Math.max(6, room);
}

/** Camera stands on `dir` (target -> camera) at a fixed distance and height. */
function shotAt(
  anchor: Point2,
  targetY: number,
  dir: Point2,
  distance: number,
  height: number,
  fov: number,
  bounds: TownWorld["bounds"],
): CameraShot {
  const fitted = fitDistance(anchor, dir, distance, bounds);
  const angle = Math.atan2(dir.x, dir.z) / DEG;
  return {
    available: true,
    position: [r3(anchor.x + dir.x * fitted), r3(targetY + height), r3(anchor.z + dir.z * fitted)],
    target: [r3(anchor.x), r3(targetY), r3(anchor.z)],
    distance: r3(fitted),
    height: r3(height),
    angle: r3(angle),
    fov,
  };
}

function unavailable(shot: CameraShot): CameraShot {
  return { ...shot, available: false };
}

/**
 * The first-load welcome vista: the whole city from the south-east, close
 * enough that the river, bridge and pagoda share the frame. It is computed
 * from the generated bounds rather than a seed-specific coordinate; the
 * distance deliberately sits outside the map edge, so this shot does not use
 * shotAt() (whose fitDistance keeps ordinary presets inside the town).
 */
function welcomeShot(world: TownWorld, aspect = 16 / 9): CameraShot {
  const width = world.bounds.maxX - world.bounds.minX;
  const depth = world.bounds.maxZ - world.bounds.minZ;
  const maxDim = Math.max(width, depth, 1);
  const center = {
    x: (world.bounds.minX + world.bounds.maxX) / 2,
    z: (world.bounds.minZ + world.bounds.maxZ) / 2,
  };
  const yaw = -78 * DEG;
  // Mid-autumn opens at 18:00 with the real moon low in the east. Looking
  // west-to-east keeps that moon inside a 40° fov while the bridge and pagoda
  // still share the frame; the 8.2° pitch leaves ~11.8° of sky in 16:9.
  // A phone screen is taller than the city is high. Keeping the 16:9 distance
  // would put the skyline in a thin band under a screenful of sky, so portrait
  // trades the wide establishing frame for a closer, higher look at the river.
  const portrait = aspect < 1;
  const distance = maxDim * (portrait ? 0.5 : 0.9);
  const height = maxDim * (portrait ? 0.235 : 0.13);
  const targetY = maxDim * 0.03;
  return {
    available: true,
    position: [r3(center.x + Math.sin(yaw) * distance), r3(targetY + height), r3(center.z + Math.cos(yaw) * distance)],
    target: [r3(center.x), r3(targetY), r3(center.z)],
    distance: r3(distance),
    height: r3(height),
    angle: -78,
    fov: portrait ? 56 : 40,
  };
}

/** City-wide overview, scaled off the map so a wider town still fills the frame. */
function overviewShot(world: TownWorld): CameraShot {
  const maxDim = Math.max(world.config.width, world.config.depth, 1);
  const center = {
    x: (world.bounds.minX + world.bounds.maxX) / 2,
    z: (world.bounds.minZ + world.bounds.maxZ) / 2,
  };
  // Aim above the rooftops so the default view keeps a strip of sky.
  return shotAt(center, maxDim * 0.11, normalise(0.66, 0.75) ?? { x: 0, z: 1 }, maxDim * 0.47, maxDim * 0.10, 45, world.bounds);
}

/** Direction from the building centre towards its street front. */
function frontOf(building: Building): Point2 {
  const offset = normalise(building.entrance.x - building.position.x, building.entrance.z - building.position.z);
  if (offset) return offset;
  const side = building.historical?.frontageSide ?? 0;
  const local = [{ x: 0, z: 1 }, { x: 1, z: 0 }, { x: 0, z: -1 }, { x: -1, z: 0 }][side];
  const c = Math.cos(building.rotation);
  const s = Math.sin(building.rotation);
  return normalise(local.x * c + local.z * s, -local.x * s + local.z * c) ?? { x: 0, z: 1 };
}

/** Compound parts are authored in the building's local frame; bring one to world space. */
function compoundPoint(building: Building, local: Point2): Point2 {
  const c = Math.cos(building.rotation);
  const s = Math.sin(building.rotation);
  return {
    x: building.position.x + local.x * c + local.z * s,
    z: building.position.z - local.x * s + local.z * c,
  };
}

interface ShopStreetAxis {
  origin: Point2;
  dir: Point2;
  length: number;
  /** Distance along the axis where the shop row sits. */
  shopMean: number;
  score: number;
}

/**
 * The market view frames the shop row rather than the longest run of paving:
 * count the storefronts standing along each commercial street.
 */
function busiestShopStreet(world: TownWorld): ShopStreetAxis | null {
  const shops = world.shops ?? [];
  let best: ShopStreetAxis | null = null;
  for (const edge of world.roads.edges) {
    if (edge.streetClass !== "market-main" && edge.streetClass !== "bridge-approach") continue;
    const a = edge.points[0];
    const b = edge.points[edge.points.length - 1];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (length < 24) continue;
    const dir = normalise(b.x - a.x, b.z - a.z);
    if (!dir) continue;
    let score = 0;
    let along = 0;
    for (const shop of shops) {
      const px = shop.entrance.x - a.x;
      const pz = shop.entrance.z - a.z;
      const t = px * dir.x + pz * dir.z;
      const offset = Math.abs(px * dir.z - pz * dir.x);
      if (t < -2 || t > length + 2 || offset > 11) continue;
      score += 1;
      along += t;
    }
    if (score === 0) continue;
    const candidate: ShopStreetAxis = { origin: { x: a.x, z: a.z }, dir, length, shopMean: along / score, score };
    if (!best || candidate.score > best.score) best = candidate;
  }
  return best;
}

function landmarkBridge(world: TownWorld): Bridge | null {
  const bridges = world.bridges ?? [];
  return bridges.find((bridge) => bridge.landmark) ?? bridges[0] ?? null;
}

function bridgeAxis(bridge: Bridge): Point2 {
  return normalise(bridge.end.x - bridge.start.x, bridge.end.z - bridge.start.z) ?? { x: 0, z: 1 };
}

function nearestRiverPoint(world: TownWorld, point: Point2): Point2 | null {
  const line = world.river?.centerline ?? [];
  let best: Point2 | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const sample of line) {
    const distance = Math.hypot(sample.x - point.x, sample.z - point.z);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = { x: sample.x, z: sample.z };
    }
  }
  return best;
}

/**
 * The bridge-foot market reads best from the approach street: find the street
 * end nearest the busier bridge head and look back along it at the bridge.
 */
function bridgeheadShot(world: TownWorld, bridge: Bridge): CameraShot | null {
  const shops = world.shops ?? [];
  const heads = [bridge.start, bridge.end];
  const southHead = heads[0];
  const northHead = heads[1];
  const head =
    southHead && northHead
      ? shops.filter((shop) => Math.hypot(shop.entrance.x - northHead.x, shop.entrance.z - northHead.z) <= 26).length >
        shops.filter((shop) => Math.hypot(shop.entrance.x - southHead.x, shop.entrance.z - southHead.z) <= 26).length
        ? northHead
        : southHead
      : southHead;
  if (!head) return null;

  let best: { dir: Point2; gap: number } | null = null;
  for (const edge of world.roads.edges) {
    if (edge.streetClass !== "market-main" && edge.streetClass !== "bridge-approach") continue;
    const a = edge.points[0];
    const b = edge.points[edge.points.length - 1];
    for (const end of [a, b]) {
      const gap = Math.hypot(end.x - head.x, end.z - head.z);
      if (gap > 18) continue;
      const axis = normalise(b.x - a.x, b.z - a.z);
      if (!axis) continue;
      // Point the camera away from the bridge, deeper into the market street.
      const away = normalise(end.x - head.x, end.z - head.z);
      const dir = away && away.x * axis.x + away.z * axis.z < 0 ? { x: -axis.x, z: -axis.z } : axis;
      if (!best || gap < best.gap) best = { dir, gap };
    }
  }
  if (!best) return null;
  return shotAt({ x: head.x, z: head.z }, 2, best.dir, 24, 6.4, 48, world.bounds);
}

/**
 * The lane view stands in the alley and looks down the stretch with the most
 * houses beside it; both ends are on the street, so the camera never leaves it.
 */
function laneShot(world: TownWorld): CameraShot | null {
  const houses = world.buildings.filter((building) => building.historical?.archetype === "house");
  let best: { a: Point2; axis: Point2; start: number } | null = null;
  let bestRun = 0;
  for (const edge of world.roads.edges) {
    if (edge.streetClass !== "alley") continue;
    if (edge.points.length < 2) continue;
    const a = edge.points[0];
    const b = edge.points[edge.points.length - 1];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (length < 36) continue;
    const axis = normalise(b.x - a.x, b.z - a.z);
    if (!axis) continue;
    let first = Number.POSITIVE_INFINITY;
    let last = Number.NEGATIVE_INFINITY;
    for (const house of houses) {
      const dx = house.position.x - a.x;
      const dz = house.position.z - a.z;
      const along = dx * axis.x + dz * axis.z;
      const offset = Math.abs(dx * axis.z - dz * axis.x);
      if (offset > 14 || along < 0 || along > length) continue;
      first = Math.min(first, along);
      last = Math.max(last, along);
    }
    if (!Number.isFinite(first)) continue;
    const run = last - first;
    if (run <= bestRun) continue;
    bestRun = run;
    best = { a: { x: a.x, z: a.z }, axis, start: clamp(first - 4, 2, Math.max(2, length - 34)) };
  }
  if (!best || bestRun < 10) return null;
  const distance = 30;
  const camera = { x: best.a.x + best.axis.x * best.start, z: best.a.z + best.axis.z * best.start };
  const target = {
    x: camera.x + best.axis.x * distance,
    z: camera.z + best.axis.z * distance,
  };
  return shotAt(target, 1.5, { x: -best.axis.x, z: -best.axis.z }, distance, 4.2, 50, world.bounds);
}

/**
 * The river view: mid-channel, low, looking downstream along the centre-line
 * itself, which keeps the camera over water and inside the map.
 */
function riverShot(world: TownWorld): CameraShot | null {
  const line = world.river?.centerline ?? [];
  if (line.length < 8) return null;
  const bridges = world.bridges ?? [];
  const span = 5;
  let bestIndex = 2;
  let bestClearance = -1;
  for (let i = 0; i <= line.length - 1 - span; i += 1) {
    let clearance = bridges.length === 0 ? 0 : Number.POSITIVE_INFINITY;
    for (const bridge of bridges) {
      clearance = Math.min(clearance, Math.hypot(line[i].x - bridge.center.x, line[i].z - bridge.center.z));
    }
    if (clearance > bestClearance) {
      bestClearance = clearance;
      bestIndex = i;
    }
  }
  const camera = line[bestIndex];
  const ahead = line[bestIndex + span];
  const distance = Math.hypot(ahead.x - camera.x, ahead.z - camera.z);
  if (distance < 8) return null;
  return shotAt(ahead, 1.2, { x: (camera.x - ahead.x) / distance, z: (camera.z - ahead.z) / distance }, distance, 2.4, 48, world.bounds);
}

function tallest(buildings: Building[]): Building | null {
  let best: Building | null = null;
  for (const building of buildings) {
    if (!best || building.height > best.height || (building.height === best.height && building.footprintArea > best.footprintArea)) {
      best = building;
    }
  }
  return best;
}

/** Front elevation of a shop street landmark: the camera stands on the street side. */
function facadeShot(world: TownWorld, building: Building): CameraShot {
  const front = frontOf(building);
  const span = Math.max(building.width, building.depth);
  const distance = Math.max(22, span * 1.4 + 14);
  const height = Math.max(9, building.height * 0.8);
  return shotAt(
    { x: building.entrance.x, z: building.entrance.z },
    building.height * 0.45,
    front,
    distance,
    height,
    46,
    world.bounds,
  );
}

/** Civic compounds are framed obliquely so the gate and the halls behind it both read. */
function compoundShot(
  world: TownWorld,
  building: Building,
  skew: number,
  height: number,
  fov: number,
  distanceScale: number,
): CameraShot {
  const yard = building.historical?.compound?.yard;
  const span = yard ? Math.max(yard.width, yard.depth) : Math.max(building.width, building.depth);
  const distance = Math.max(34, span * distanceScale + 14);
  const targetY = building.historical?.compound ? 4.4 : building.height * 0.45;
  return shotAt(
    { x: building.entrance.x, z: building.entrance.z },
    targetY,
    rotate(frontOf(building), skew),
    distance,
    height,
    fov,
    world.bounds,
  );
}

function mansionShot(world: TownWorld, building: Building): CameraShot {
  const compound = building.historical?.compound;
  if (!compound) return facadeShot(world, building);
  const court =
    compound.courtyards.find((entry) => entry.role === "middle") ??
    compound.courtyards.find((entry) => entry.role === "front");
  const anchor = court ? compoundPoint(building, court) : { x: building.position.x, z: building.position.z };
  const span = Math.max(compound.yard.width, compound.yard.depth);
  return shotAt(
    anchor,
    5,
    rotate(frontOf(building), 32),
    span * 0.85 + 16,
    14 + compound.yard.wallHeight,
    44,
    world.bounds,
  );
}

function templeShot(world: TownWorld, building: Building, aspect = 16 / 9): CameraShot {
  const compound = building.historical?.compound;
  const pagoda = compound?.pagoda;
  if (!compound || !pagoda) return compoundShot(world, building, 24, 14, 45, 0.7);
  const anchor = compoundPoint(building, { x: pagoda.x, z: pagoda.z });
  const tower =
    pagoda.baseHeight +
    pagoda.storeys * (pagoda.storeyHeight + pagoda.eaveRise + pagoda.storeyGap) +
    pagoda.capRise +
    pagoda.finialHeight;
  const targetY = tower * 0.45;
  const dir = rotate(frontOf(building), 24);
  if (aspect >= 1) {
    const shot = shotAt(anchor, targetY, dir, tower * 1.35 + 8, 6 + tower * 0.3, 50, world.bounds);
    // A short landscape phone puts the card over the left half. Aim a little
    // left of the tower so the pagoda lands in the clear half beside the card.
    if (!shot.available || aspect < 2.8) return shot;
    const shift = tower * 0.55;
    return {
      ...shot,
      target: [r3(shot.target[0] - dir.z * shift), shot.target[1], r3(shot.target[2] + dir.x * shift)],
    };
  }
  // A portrait card takes the top of the screen. The temple sits near the map
  // edge, so shotAt() would clamp the step-back; take the same ray without the
  // edge limit and frame the finial and plinth below the card.
  const distance = (tower * 1.35 + 8) * 1.5;
  const height = (6 + tower * 0.3) * 1.5;
  return {
    available: true,
    position: [r3(anchor.x + dir.x * distance), r3(targetY + height), r3(anchor.z + dir.z * distance)],
    target: [r3(anchor.x), r3(targetY), r3(anchor.z)],
    distance: r3(distance),
    height: r3(height),
    angle: r3(Math.atan2(dir.x, dir.z) / DEG),
    fov: 50,
  };
}

function dockShot(world: TownWorld): CameraShot | null {
  const docks = world.docks ?? [];
  if (docks.length === 0) return null;
  const cargo = docks.filter((dock) => dock.type === "cargo");
  const pool = cargo.length > 0 ? cargo : docks;
  // Prefer the wharf with the most warehouse buildings standing on it.
  let best = pool[0];
  let bestScore = -1;
  for (const dock of pool) {
    const warehouses = world.buildings.filter(
      (building) =>
        building.historical?.archetype === "warehouse" &&
        Math.hypot(building.position.x - dock.position.x, building.position.z - dock.position.z) < 45,
    ).length;
    if (warehouses > bestScore) {
      bestScore = warehouses;
      best = dock;
    }
  }
  const water = nearestRiverPoint(world, best.position);
  const dir = water ? normalise(water.x - best.position.x, water.z - best.position.z) : null;
  return shotAt({ x: best.position.x, z: best.position.z }, 2.4, dir ?? { x: 0, z: 1 }, 22, 7.5, 46, world.bounds);
}

/**
 * Resolve one authored view against the generated city. Anchors come from real
 * world data only: a preset whose landmark is absent reports `available:false`
 * instead of inventing a coordinate, and the caller leaves the camera alone.
 */
/** The default first-screen shot; falls back to the authored overview if the landmark is absent. */
export function resolveWelcomeShot(world: TownWorld, aspect = 16 / 9): CameraShot {
  const overview = overviewShot(world);
  if (world.stylePreset !== "northern-song-bianjing" || !landmarkBridge(world)) return overview;
  return welcomeShot(world, aspect);
}

/**
 * Keep the welcome frame's horizontal field constant when the viewport gets
 * narrower, so a 4:3 window does not crop the city edges. Ordinary presets keep
 * their authored vertical fov.
 */
export function welcomeFov(baseFov: number, aspect: number): number {
  // Portrait gets its own authored frame; widening it to keep 16:9 horizontal
  // field is what produced the empty-sky phone view.
  if (aspect < 1) return baseFov;
  if (aspect >= 2.06) return baseFov;
  const safeAspect = Math.max(aspect, 0.1);
  const half = Math.tan((baseFov * DEG) / 2) * 2.06;
  return Math.min(110, (2 * Math.atan(half / safeAspect)) / DEG);
}

export function resolveCameraShot(world: TownWorld, preset: CameraPresetId, aspect = 16 / 9): CameraShot {
  const overview = overviewShot(world);
  if (world.stylePreset !== "northern-song-bianjing") {
    return preset === "A" ? overview : unavailable(overview);
  }

  if (preset === "A") return overview;

  if (preset === "B") {
    const bridge = landmarkBridge(world);
    if (!bridge) return unavailable(overview);
    const axis = bridgeAxis(bridge);
    const perpendicular = { x: -axis.z, z: axis.x };
    return shotAt(
      { x: bridge.center.x, z: bridge.center.z },
      bridge.archRise * 0.55 + 1.6,
      perpendicular,
      Math.max(30, bridge.span * 0.8),
      bridge.archRise + 8,
      42,
      world.bounds,
    );
  }

  if (preset === "C") {
    const street = busiestShopStreet(world);
    if (!street) return unavailable(overview);
    const camAlong = clamp01((street.shopMean - 22) / street.length) * street.length;
    const lookAlong = Math.min(street.length, camAlong + 36);
    const distance = Math.max(12, lookAlong - camAlong);
    return shotAt(
      { x: street.origin.x + street.dir.x * lookAlong, z: street.origin.z + street.dir.z * lookAlong },
      2.2,
      { x: -street.dir.x, z: -street.dir.z },
      distance,
      4.6,
      50,
      world.bounds,
    );
  }

  if (preset === "D") {
    return riverShot(world) ?? unavailable(overview);
  }

  if (preset === "E") {
    const bridge = landmarkBridge(world);
    const shot = bridge ? bridgeheadShot(world, bridge) : null;
    return shot ?? unavailable(overview);
  }

  if (preset === "F") {
    const shop = tallest(
      world.buildings.filter(
        (building) => building.historical?.archetype === "restaurant" || building.historical?.archetype === "teahouse",
      ),
    );
    return shop ? facadeShot(world, shop) : unavailable(overview);
  }

  if (preset === "G") {
    const mansion = tallest(world.buildings.filter((building) => building.historical?.archetype === "courtyard-mansion"));
    return mansion ? mansionShot(world, mansion) : unavailable(overview);
  }

  if (preset === "H") {
    const yamen = world.buildings.find((building) => building.historical?.archetype === "yamen");
    return yamen ? compoundShot(world, yamen, 18, 15, 45, 0.6) : unavailable(overview);
  }

  if (preset === "I") {
    const school = world.buildings.find((building) => building.historical?.archetype === "school");
    return school ? compoundShot(world, school, -16, 12.5, 46, 0.55) : unavailable(overview);
  }

  if (preset === "J") {
    const temple = world.buildings.find((building) => building.historical?.archetype === "temple");
    return temple ? templeShot(world, temple, aspect) : unavailable(overview);
  }

  if (preset === "K") {
    return dockShot(world) ?? unavailable(overview);
  }

  return laneShot(world) ?? unavailable(overview);
}

/** Ease for the preset transition: slow out of the old frame, slow into the new one. */
export function easeInOutCubic(t: number): number {
  const k = clamp01(t);
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
}

/**
 * Transition length for a preset change: short hops must not crawl and a
 * cross-city jump must not snap, so the travel is folded into 0.8-1.8 s.
 */
export function cameraTransitionSeconds(
  from: { position: readonly number[]; target: readonly number[] },
  to: { position: readonly number[]; target: readonly number[] },
): number {
  const travel =
    Math.hypot(to.position[0] - from.position[0], to.position[1] - from.position[1], to.position[2] - from.position[2]) +
    Math.hypot(to.target[0] - from.target[0], to.target[2] - from.target[2]);
  return r3(clamp(0.8 + travel / 420, 0.8, 1.8));
}
