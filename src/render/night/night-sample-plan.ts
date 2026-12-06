import * as THREE from "three";
import type { Building, TownWorld } from "../../world/types";
import { buildRoofGeometry, type RoofForm, type RoofSpec } from "../traditional-buildings/roof-geometry";

/** One merged additive surface batch; positions are world-space triangles. */
export interface NightSurfacePlan {
  positions: number[];
  colors: number[];
}

export interface NightSpotPlan {
  id: string;
  position: [number, number, number];
  target: [number, number, number];
  angle: number;
  distance: number;
  intensity: number;
  color: string;
}

export interface NightWorldPlan {
  buildings: string[];
  surfaces: NightSurfacePlan;
  windows: NightSurfacePlan;
  pagoda: NightSurfacePlan;
  bridgeIds: string[];
  pagodaAnchor: { x: number; z: number; targetY: number; tiers: number } | null;
  spots: NightSpotPlan[];
}

type RGB = [number, number, number];
type Point = [number, number, number];

const BRIDGE_ID = "bridge-rainbow";
const SPOT_COLOR = "#ffd39a";

function rgb(hex: string): RGB {
  const color = new THREE.Color(hex);
  return [color.r, color.g, color.b];
}

function mix(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}


function pushTriangle(target: NightSurfacePlan, a: Point, b: Point, c: Point, color: RGB): void {
  target.positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  for (let i = 0; i < 3; i += 1) target.colors.push(color[0], color[1], color[2]);
}

function pushQuad(target: NightSurfacePlan, a: Point, b: Point, c: Point, d: Point, color: RGB): void {
  pushTriangle(target, a, b, c, color);
  pushTriangle(target, a, c, d, color);
}

function pushQuadGradient(target: NightSurfacePlan, a: Point, b: Point, c: Point, d: Point, bottom: RGB, top: RGB): void {
  target.positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  target.colors.push(bottom[0], bottom[1], bottom[2], bottom[0], bottom[1], bottom[2], top[0], top[1], top[2]);
  target.positions.push(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]);
  target.colors.push(bottom[0], bottom[1], bottom[2], top[0], top[1], top[2], top[0], top[1], top[2]);
}

/** Y-rotation from building-local to world, matching the renderer. */
function localToWorld(building: Building, x: number, y: number, z: number): Point {
  const c = Math.cos(building.rotation);
  const s = Math.sin(building.rotation);
  return [
    building.position.x + x * c + z * s,
    building.position.y + y,
    building.position.z - x * s + z * c,
  ];
}

function buildingMatrix(building: Building): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(building.position.x, building.position.y, building.position.z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), building.rotation),
    new THREE.Vector3(1, 1, 1)
  );
}

function addGeometryTriangles(
  target: NightSurfacePlan,
  geometry: THREE.BufferGeometry,
  matrix: THREE.Matrix4,
  colorFor: (normal: THREE.Vector3, point: THREE.Vector3) => RGB
): number {
  const copy = geometry.clone();
  copy.applyMatrix4(matrix);
  const source = copy.index ? copy.toNonIndexed() : copy;
  const position = source.getAttribute("position");
  const normalAttr = source.getAttribute("normal");
  const normal = new THREE.Vector3();
  const point = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 3) {
    const a = new THREE.Vector3().fromBufferAttribute(position, i);
    const b = new THREE.Vector3().fromBufferAttribute(position, i + 1);
    const c = new THREE.Vector3().fromBufferAttribute(position, i + 2);
    point.copy(a).add(b).add(c).multiplyScalar(1 / 3);
    if (normalAttr) normal.fromBufferAttribute(normalAttr, i);
    else normal.set(0, 1, 0);
    const color = colorFor(normal, point);
    pushTriangle(target, [a.x, a.y, a.z], [b.x, b.y, b.z], [c.x, c.y, c.z], color);
  }
  copy.dispose();
  return position.count / 3;
}

function pushLocalBox(
  target: NightSurfacePlan,
  building: Building,
  cx: number, cy: number, cz: number,
  width: number, height: number, depth: number,
  bottom: RGB, top: RGB
): void {
  const x0 = cx - width / 2;
  const x1 = cx + width / 2;
  const y0 = cy - height / 2;
  const y1 = cy + height / 2;
  const z0 = cz - depth / 2;
  const z1 = cz + depth / 2;
  const p = (x: number, y: number, z: number): Point => localToWorld(building, x, y, z);
  pushQuadGradient(target, p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), bottom, top);
  pushQuadGradient(target, p(x1, y0, z0), p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), bottom, top);
  pushQuadGradient(target, p(x1, y0, z1), p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), bottom, top);
  pushQuadGradient(target, p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), bottom, top);
  pushQuad(target, p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), p(x0, y1, z0), top);
}

function roofSpecFor(building: Building): RoofSpec {
  const roof = building.historical?.roof;
  const form: RoofForm = roof?.form ?? "gable";
  const eaves = (roof?.eavesDepth ?? 1) * (form === "overhang" ? 1.15 : 1);
  return {
    width: building.width,
    depth: building.depth,
    rise: (building.depth / 2) * (roof?.pitch ?? 0.45),
    eaves,
    form,
  };
}

/** Facade local frame: tangent, outward normal and half-length. */
function facadeFrame(building: Building, side: number): { tangent: Point; normal: Point; half: number } {
  switch (side) {
    case 1: return { tangent: [0, 0, -1], normal: [1, 0, 0], half: building.depth / 2 };
    case 2: return { tangent: [1, 0, 0], normal: [0, 0, -1], half: building.width / 2 };
    case 3: return { tangent: [0, 0, 1], normal: [-1, 0, 0], half: building.depth / 2 };
    default: return { tangent: [1, 0, 0], normal: [0, 0, 1], half: building.width / 2 };
  }
}

function wallQuad(
  target: NightSurfacePlan,
  building: Building,
  side: number,
  y0: number,
  y1: number,
  offset: number,
  bottom: RGB,
  top: RGB
): void {
  const frame = facadeFrame(building, side);
  const half = frame.half;
  const n = frame.normal;
  const t = frame.tangent;
  const at = (u: number, y: number): Point => localToWorld(
    building,
    n[0] * offset + t[0] * u,
    y,
    n[2] * offset + t[2] * u
  );
  pushQuadGradient(target, at(-half, y0), at(half, y0), at(half, y1), at(-half, y1), bottom, top);
}

function addWindow(
  target: NightSurfacePlan,
  building: Building,
  side: number,
  u: number,
  y: number,
  width: number,
  height: number,
  color: RGB
): void {
  const frame = facadeFrame(building, side);
  const n = frame.normal;
  const t = frame.tangent;
  const off = frame.half + 0.085;
  const at = (du: number, dy: number): Point => localToWorld(
    building,
    n[0] * off + t[0] * (u + du),
    y + dy,
    n[2] * off + t[2] * (u + du)
  );
  const hw = width / 2;
  const hh = height / 2;
  pushQuad(target, at(-hw, -hh), at(hw, -hh), at(hw, hh), at(-hw, hh), color);
}

function addOrdinaryBuilding(building: Building, surfaces: NightSurfacePlan, windows: NightSurfacePlan): void {
  const w = building.width;
  const d = building.depth;
  const h = building.height;
  const floors = Math.max(1, building.floors);
  const frontageSide = building.historical?.frontageSide ?? 0;
  const riverSide = building.position.z < 0 ? 0 : 2;
  const wallLow = rgb("#2b1a0e");
  const wallHigh = rgb("#d08a43");
  const sideLow = rgb("#1b1109");
  const sideHigh = rgb("#7a4a22");
  const backLow = rgb("#130c07");
  const backHigh = rgb("#4b2d16");
  // Four wall planes, with the river-facing plane carrying most of the light.
  for (const side of [0, 1, 2, 3]) {
    const strong = side === frontageSide || side === riverSide;
    wallQuad(
      surfaces,
      building,
      side,
      0.3,
      h - 0.02,
      0.055,
      strong ? wallLow : side === (frontageSide + 2) % 4 ? backLow : sideLow,
      strong ? wallHigh : side === (frontageSide + 2) % 4 ? backHigh : sideHigh
    );
  }
  // Storey bands and the timber columns on the river-facing facade.
  const riverFrame = facadeFrame(building, riverSide);
  const bandColor = rgb("#e0a052");
  for (let level = 0; level < floors; level += 1) {
    const bandY = Math.min(h - 0.18, (level * h) / floors + 0.16);
    wallQuad(windows, building, riverSide, bandY, bandY + 0.1, 0.09, bandColor, bandColor);
  }
  const columns = Math.max(2, Math.min(5, Math.round(w / 2.4) + 1));
  for (let i = 0; i < columns; i += 1) {
    const x = -w / 2 + 0.35 + (i * (w - 0.7)) / Math.max(1, columns - 1);
    const frame = riverFrame;
    const at = (dx: number, y: number): Point => localToWorld(
      building,
      frame.normal[0] * 0.075 + frame.tangent[0] * (x + dx),
      y,
      frame.normal[2] * 0.075 + frame.tangent[2] * (x + dx)
    );
    pushQuadGradient(windows, at(-0.09, 0.3), at(0.09, 0.3), at(0.09, h - 0.05), at(-0.09, h - 0.05), rgb("#5c3518"), rgb("#d2924a"));
  }
  // Eave fascia and roof: real roof geometry, not an abstract line.
  const spec = roofSpecFor(building);
  const roof = buildRoofGeometry(spec);
  const matrix = buildingMatrix(building).multiply(new THREE.Matrix4().makeTranslation(0, h, 0));
  addGeometryTriangles(surfaces, roof, matrix, (normal, _point) => {
    if (normal.y < -0.15) return rgb("#24160c");
    const t = THREE.MathUtils.clamp((_point.y - h) / Math.max(0.5, spec.rise + 0.4), 0, 1);
    return mix(rgb("#5a3218"), rgb("#d18a3e"), 0.25 + t * 0.65);
  });
  roof.dispose();
  const metrics = { halfWidth: w / 2 + spec.eaves, halfDepth: d / 2 + spec.eaves, ridgeHalf: spec.form === "hip" ? Math.max(0.6, w * 0.16) : w / 2 + spec.eaves };
  pushLocalBox(surfaces, building, 0, h + spec.rise + 0.08, 0, metrics.ridgeHalf * 2 + 0.2, 0.12, 0.2, rgb("#9e6028"), rgb("#ffd27a"));
  for (const side of [1, -1]) {
    pushLocalBox(surfaces, building, 0, h + 0.05, side * metrics.halfDepth, metrics.halfWidth * 2, 0.14, 0.14, rgb("#a9692e"), rgb("#f0b25b"));
  }
  // Windows and door on the facade that faces the river.
  const windowColor = rgb("#ffd18a");
  const doorColor = rgb("#ffc06a");
  const rows = Math.max(1, floors);
  for (let row = 0; row < rows; row += 1) {
    const y = 1.15 + row * (h / rows);
    if (y > h - 0.5) continue;
    for (let col = 0; col < 3; col += 1) {
      const u = (col - 1) * Math.min(2.1, w * 0.26);
      addWindow(windows, building, riverSide, u, y, Math.min(0.78, w * 0.15), Math.min(0.9, h / rows * 0.35), windowColor);
    }
  }
  addWindow(windows, building, riverSide, 0, 1.15, 1.25, 1.95, doorColor);
  if (building.historical?.facade.signboardEnabled || building.type === "shop") {
    addWindow(windows, building, riverSide, 0, 2.55, Math.min(2.3, w * 0.55), 0.58, rgb("#ffb35f"));
  }
  if (building.historical?.galleryDepth && building.historical.galleryDepth > 0.4) {
    const g = building.historical.galleryDepth;
    pushLocalBox(surfaces, building, 0, 2.6, d / 2 + g / 2, w + 0.2, 0.12, g, rgb("#3b2410"), rgb("#9a5b27"));
  }
}

function addPagoda(building: Building, target: NightSurfacePlan): number {
  const p = building.historical?.compound?.pagoda;
  if (!p) return 0;
  const stoneLow = rgb("#2b2218");
  const stoneHigh = rgb("#9b7448");
  const bodyLow = rgb("#3a2413");
  const bodyHigh = rgb("#c6813e");
  const gold = rgb("#ffd07a");
  pushLocalBox(target, building, p.x, (p.baseHeight - 0.15) / 2, p.z, p.baseWidth, p.baseHeight - 0.15, p.baseWidth, stoneLow, stoneHigh);
  pushLocalBox(target, building, p.x, p.baseHeight - 0.1, p.z, p.baseWidth - 0.7, 0.2, p.baseWidth - 0.7, stoneHigh, gold);
  let y = p.baseHeight;
  for (let level = 0; level < p.storeys; level += 1) {
    const bodyWidth = Math.max(1.6, p.bodyWidth - level * p.taper);
    const top = y + p.storeyHeight;
    pushLocalBox(target, building, p.x, y + p.storeyHeight / 2, p.z, bodyWidth, p.storeyHeight, bodyWidth, bodyLow, bodyHigh);
    const at = (u: number, yy: number): Point => localToWorld(building, p.x + u, yy, p.z + bodyWidth / 2 + 0.09);
    // Three lit openings per storey read as doors/windows without inventing a new tower model.
    for (const u of [-bodyWidth * 0.25, 0, bodyWidth * 0.25]) {
      const w = Math.min(0.72, bodyWidth * 0.16);
      pushQuad(target, at(u - w / 2, y + 0.9), at(u + w / 2, y + 0.9), at(u + w / 2, y + 1.9), at(u - w / 2, y + 1.9), gold);
    }
    const eaveWidth = bodyWidth + 2 * (p.eaveOverhang + 0.15);
    const eaveSpec: RoofSpec = { width: eaveWidth, depth: eaveWidth, rise: p.eaveRise, eaves: 0.15, form: "hip" };
    const eave = buildRoofGeometry(eaveSpec);
    const matrix = buildingMatrix(building).multiply(new THREE.Matrix4().makeTranslation(p.x, top, p.z));
    addGeometryTriangles(target, eave, matrix, (normal, point) => {
      if (normal.y < -0.15) return rgb("#2a180b");
      const t = THREE.MathUtils.clamp((point.y - top) / Math.max(0.5, p.eaveRise), 0, 1);
      return mix(rgb("#7a441d"), rgb("#ffc06c"), 0.3 + t * 0.6);
    });
    eave.dispose();
    const eaveHalf = eaveWidth / 2;
    for (const side of [-1, 1]) {
      pushLocalBox(target, building, p.x, top + 0.03, p.z + side * eaveHalf, eaveWidth, 0.12, 0.16, rgb("#9c5b23"), gold);
      pushLocalBox(target, building, p.x + side * eaveHalf, top + 0.03, p.z, 0.16, 0.12, eaveWidth, rgb("#9c5b23"), gold);
    }
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        pushLocalBox(target, building, p.x + sx * (bodyWidth / 2 + 0.02), y + p.storeyHeight / 2, p.z + sz * (bodyWidth / 2 + 0.02), 0.16, p.storeyHeight, 0.16, rgb("#5b3417"), gold);
      }
    }
    y = top + p.storeyGap;
  }
  const capSpec: RoofSpec = { width: p.capWidth, depth: p.capWidth, rise: p.capRise, eaves: 0.18, form: "hip" };
  const cap = buildRoofGeometry(capSpec);
  const capMatrix = buildingMatrix(building).multiply(new THREE.Matrix4().makeTranslation(p.x, y, p.z));
  addGeometryTriangles(target, cap, capMatrix, (normal, point) => {
    if (normal.y < -0.15) return rgb("#2a180b");
    const t = THREE.MathUtils.clamp((point.y - y) / Math.max(0.5, p.capRise), 0, 1);
    return mix(rgb("#8a4a1c"), rgb("#ffd078"), 0.35 + t * 0.55);
  });
  cap.dispose();
  const spire = y + p.capRise;
  pushLocalBox(target, building, p.x, spire + p.finialHeight / 2, p.z, 0.18, p.finialHeight, 0.18, rgb("#9c5b23"), gold);
  for (const ratio of [0.5, 0.67, 0.84]) {
    const size = 0.9 - (ratio - 0.5) * 0.7;
    pushLocalBox(target, building, p.x, spire + p.finialHeight * ratio, p.z, size, 0.1, size, gold, gold);
  }
  return p.storeys;
}

function distanceToRiver(world: TownWorld, building: Building): number {
  const points = world.river?.centerline ?? [];
  let best = Number.POSITIVE_INFINITY;
  for (const point of points) {
    best = Math.min(best, Math.hypot(point.x - building.position.x, point.z - building.position.z));
  }
  return best;
}

/** Ordinary riverfront rows plus any courtyard close enough to read as riverside. */
export function findNightBuildings(world: TownWorld): Building[] {
  const selected = world.buildings.filter((building) => {
    const data = building.historical;
    if (!data) return false;
    if (data.riverfront && !data.compound) return true;
    return !!data.compound && distanceToRiver(world, building) < 62;
  });
  selected.sort((a, b) => a.id.localeCompare(b.id));
  return selected;
}

function addSpots(world: TownWorld): NightSpotPlan[] {
  const bridge = world.bridges?.find((candidate) => candidate.id === BRIDGE_ID) ?? world.bridges?.[0];
  if (!bridge) return [];
  const y = Math.max(4, bridge.navigationClearance);
  return [
    { id: "bridge-north", position: [bridge.center.x - 10, 10.5, bridge.center.z - 22], target: [bridge.center.x, y, bridge.center.z], angle: Math.PI / 4.6, distance: 56, intensity: 26, color: SPOT_COLOR },
    { id: "bridge-south", position: [bridge.center.x + 10, 10.5, bridge.center.z + 22], target: [bridge.center.x, y, bridge.center.z], angle: Math.PI / 4.6, distance: 56, intensity: 23, color: SPOT_COLOR },
  ];
}

export function planNightSample(world: TownWorld): NightWorldPlan {
  const surfaces: NightSurfacePlan = { positions: [], colors: [] };
  const windows: NightSurfacePlan = { positions: [], colors: [] };
  const pagoda: NightSurfacePlan = { positions: [], colors: [] };
  const buildings = findNightBuildings(world);
  for (const building of buildings) {
    if (building.historical?.compound) {
      for (const part of building.historical.compound.parts) {
        if (part.height < 1.2 || part.role === "perimeter-wall") continue;
        const spec: RoofSpec = { width: part.width, depth: part.depth, rise: Math.max(odpartHeight(part), 0.5), eaves: 0.45, form: "gable" };
        pushLocalBox(surfaces, building, part.x, part.height / 2, part.z, part.width, part.height, part.depth, rgb("#2b1a0e"), rgb("#9b642e"));
        const roof = buildRoofGeometry(spec);
        const matrix = buildingMatrix(building).multiply(new THREE.Matrix4().makeTranslation(part.x, part.height, part.z));
        addGeometryTriangles(surfaces, roof, matrix, (normal, _point) => {
          if (normal.y < -0.15) return rgb("#24160c");
          return mix(rgb("#5a3218"), rgb("#c6813e"), normal.y > 0 ? 0.6 : 0.25);
        });
        roof.dispose();
      }
      continue;
    }
    addOrdinaryBuilding(building, surfaces, windows);
  }
  const temple = world.buildings.find((building) => building.historical?.compound?.pagoda);
  if (temple) addPagoda(temple, pagoda);
  const p = temple?.historical?.compound?.pagoda;
  const anchor = temple && p
    ? (() => { const [x, , z] = localToWorld(temple, p.x, 0, p.z); return { x, z, targetY: p.baseHeight + p.storeys * p.storeyHeight * 0.58, tiers: p.storeys }; })()
    : null;
  return {
    buildings: buildings.map((building) => building.id),
    surfaces,
    windows,
    pagoda,
    bridgeIds: (world.bridges ?? []).map((bridge) => bridge.id),
    pagodaAnchor: anchor,
    spots: addSpots(world),
  };
}

/** Roof rise for a compound hall, derived from its footprint rather than a fixed constant. */
function odpartHeight(part: { depth: number }): number {
  return part.depth * 0.45;
}

export function roofOutlineSegments(building: Building): number[] {
  const roof = building.historical?.roof;
  const eaves = Math.max(0.35, roof?.eavesDepth ?? 1);
  const pitch = roof?.pitch ?? 0.45;
  const form = roof?.form ?? "gable";
  const width = building.width + eaves * 2;
  const depth = building.depth + eaves * 2;
  const eaveY = building.height + 0.18;
  const rise = (building.depth / 2) * pitch;
  const ridgeY = eaveY + rise + 0.36;
  const ridgeHalf = form === "hip" ? width * 0.30 : width * 0.45;
  const out: number[] = [];
  const corner = (x: number, z: number, y: number) => localToWorld(building, x, y, z);
  const a = corner(-width / 2, -depth / 2, eaveY);
  const b = corner(width / 2, -depth / 2, eaveY);
  const c = corner(width / 2, depth / 2, eaveY);
  const d = corner(-width / 2, depth / 2, eaveY);
  const ridgeA = corner(-ridgeHalf, 0, ridgeY);
  const ridgeB = corner(ridgeHalf, 0, ridgeY);
  const line = (p: Point, q: Point) => { out.push(p[0], p[1], p[2], q[0], q[1], q[2]); };
  line(a, b); line(b, c); line(c, d); line(d, a); line(ridgeA, ridgeB);
  line(ridgeA, a); line(ridgeA, d); line(ridgeB, b); line(ridgeB, c);
  return out;
}

export function isNightMinute(minuteOfDay: number): boolean {
  return minuteOfDay >= 17 * 60 || minuteOfDay < 6 * 60;
}