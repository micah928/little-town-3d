/**
 * 空间关系审计（专项 6.4）。
 *
 * 与 src/render/traditional-buildings/structure-check.ts 的分工：那一层只查单栋内部的柱、梁、
 * 洞口与屋顶是否自洽；这一层只查栋与栋、栋与街道 / 河道 / 桥 / 码头 / 院墙之间的关系。
 * 因此本文件不需要也不允许 import three / React / DOM：输入是 TownWorld（外加步行网与航道网），
 * 输出是可 JSON 序列化的问题清单。判据写在各段落注释里，量值统一用米。
 */
import { NORTHERN_SONG_STREETS } from "../data/styles/northern-song/street-config";
import { ARCHETYPE_RULES } from "../data/styles/northern-song/architecture-config";
import { planEntranceSteps, type EntranceStep } from "./historical-buildings/entrance-steps";
import type { StreetClass } from "../data/styles/northern-song/street-config";
import type { WalkEdge, WalkNetwork } from "./navigation/navigation-types";
import { riverDistance } from "./river/river-geometry";
import type { Building, PropKind, TownProp, TownWorld } from "./types";
import type { CompoundMassing } from "./types/compound-massing";
import type { DockingSlot, WaterwayNetwork } from "./waterway/waterway-types";

export type SpatialIssueCode =
  | "building-in-road"
  | "building-out-of-lot"
  | "door-blocked"
  | "tree-in-building"
  | "pedestrian-through-wall"
  | "boat-in-dock"
  | "bridge-river-seam"
  | "stair-placement"
  | "compound-wall-misaligned";

export type SpatialSeverity = "error" | "warn" | "info";

/** One measured spatial conflict. `measure` is always metres. */
export interface SpatialIssue {
  code: SpatialIssueCode;
  severity: SpatialSeverity;
  /** The object the issue is filed against (building / prop / bridge / slot id). */
  subjectId: string;
  /** Every other object that takes part in the conflict. */
  otherIds: string[];
  /** World point where the two objects meet, not the subject centre. */
  position: { x: number; z: number };
  measure: number;
  note: string;
}

export interface SpatialAuditInput {
  town: TownWorld;
  /** buildWalkNetwork(town).network — required for ⑤, its absence is reported, not guessed. */
  walkNetwork?: WalkNetwork | null;
  /** buildWaterwayNetwork(town).network — required for ⑥. */
  waterway?: WaterwayNetwork | null;
}

/** Which of the nine checks can actually be decided from the world data. */
export interface SpatialCheckCoverage {
  code: SpatialIssueCode;
  decidable: boolean;
  /** Fields that would be needed to decide it, when decidable is false. */
  missing: string;
}

export const SPATIAL_COVERAGE: readonly SpatialCheckCoverage[] = [
  { code: "building-in-road", decidable: true, missing: "" },
  { code: "building-out-of-lot", decidable: true, missing: "" },
  { code: "door-blocked", decidable: true, missing: "" },
  { code: "tree-in-building", decidable: true, missing: "" },
  { code: "pedestrian-through-wall", decidable: true, missing: "" },
  { code: "boat-in-dock", decidable: true, missing: "" },
  { code: "bridge-river-seam", decidable: true, missing: "" },
  { code: "stair-placement", decidable: true, missing: "" },
  { code: "compound-wall-misaligned", decidable: true, missing: "" },
];

/** 出檐在渲染层的两个加宽口径：悬山挑檐 ×1.15，博风板另加 0.5 m。 */
export const EAVE_OVERHANG_FACTOR = 1.15;
export const EAVE_GABLE_OVER = 0.5;

/** 门口净空走廊：宽 1.8 m（两人并行），自门洞外表面向外 3 m。 */
const DOOR_CORRIDOR_WIDTH = 1.8;
const DOOR_CORRIDOR_DEPTH = 3;

/** 树冠外接圆半径（米），取自 render/historical-props/prop-parts.ts 的叶团几何，世界数据无此字段。 */
const CANOPY_RADIUS: Partial<Record<PropKind, number>> = {
  tree: 1.45,
  willow: 1.4,
  pine: 1.25,
  bamboo: 0.65,
  bush: 0.7,
};

/** 道具底面外接圆半径（米），按 prop-parts.ts 的箱体尺度取近似值。 */
const PROP_FOOTPRINT_RADIUS: Partial<Record<PropKind, number>> = {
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
  "stone-lantern": 0.3,
  planter: 0.6,
  "stone-stele": 0.5,
  "incense-burner": 0.5,
  rockery: 1.2,
  "river-rock": 0.8,
  "water-stairs": 1,
};

/** 船体半宽 / 半长（米），取自 world/boats 的船型预设，船只道具按最大船型取值。 */
const BOAT_HALF_BEAM = 1.05;
const BOAT_HALF_LENGTH = 3.4;

/** 判定阈值：小于 5 cm 的接触算作图元贴合，不算缺陷。 */
const EPS = 0.05;

interface Box2 {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface Point2 {
  x: number;
  z: number;
}

function boxFromPoints(points: readonly Point2[]): Box2 {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const point of points) {
    if (point.x < minX) minX = point.x;
    if (point.x > maxX) maxX = point.x;
    if (point.z < minZ) minZ = point.z;
    if (point.z > maxZ) maxZ = point.z;
  }
  return { minX, maxX, minZ, maxZ };
}

function boxCentre(box: Box2): Point2 {
  return { x: (box.minX + box.maxX) / 2, z: (box.minZ + box.maxZ) / 2 };
}

function distancePointToBox(point: Point2, box: Box2): number {
  const dx = Math.max(box.minX - point.x, 0, point.x - box.maxX);
  const dz = Math.max(box.minZ - point.z, 0, point.z - box.maxZ);
  return Math.hypot(dx, dz);
}

function boxesOverlap(a: Box2, b: Box2): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
}

function boxOverlapDepth(a: Box2, b: Box2): number {
  const dx = Math.min(a.maxX - b.minX, b.maxX - a.minX);
  const dz = Math.min(a.maxZ - b.minZ, b.maxZ - a.minZ);
  return Math.min(dx, dz);
}

/** 历史建筑的 rotation 只取 0 / ±π/2 / π，AABB 与 OBB 在此时等价；其它角度取下 AABB 是保守估计。 */
function buildingBox(building: Building, inflate = 0): Box2 {
  const cos = Math.abs(Math.cos(building.rotation));
  const sin = Math.abs(Math.sin(building.rotation));
  const halfX = (cos * building.width + sin * building.depth) / 2 + inflate;
  const halfZ = (sin * building.width + cos * building.depth) / 2 + inflate;
  return {
    minX: building.position.x - halfX,
    maxX: building.position.x + halfX,
    minZ: building.position.z - halfZ,
    maxZ: building.position.z + halfZ,
  };
}

/** 洞口朝外的法向：本地 +z 绕 Y 轴转 rotation。 */
function outwardOf(building: Building): Point2 {
  return { x: Math.sin(building.rotation), z: Math.cos(building.rotation) };
}

function sampleBoxOutline(box: Box2): Point2[] {
  const corners: Point2[] = [
    { x: box.minX, z: box.minZ },
    { x: box.maxX, z: box.minZ },
    { x: box.maxX, z: box.maxZ },
    { x: box.minX, z: box.maxZ },
  ];
  const out: Point2[] = [];
  for (let index = 0; index < corners.length; index += 1) {
    const from = corners[index];
    const to = corners[(index + 1) % corners.length];
    for (const t of [0, 0.25, 0.5, 0.75]) {
      out.push({ x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t });
    }
  }
  return out;
}

function distanceToPolyline(point: Point2, polyline: readonly Point2[]): number {
  let best = Infinity;
  for (let index = 0; index < polyline.length - 1; index += 1) {
    const a = polyline[index];
    const b = polyline[index + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lengthSq = dx * dx + dz * dz;
    const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / lengthSq));
    const cx = a.x + dx * t;
    const cz = a.z + dz * t;
    const dist = Math.hypot(point.x - cx, point.z - cz);
    if (dist < best) best = dist;
  }
  return polyline.length === 1 ? Math.hypot(point.x - polyline[0].x, point.z - polyline[0].z) : best;
}

function pointInPolygon(point: Point2, polygon: readonly Point2[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const a = polygon[i];
    const b = polygon[j];
    const crosses = a.z > point.z !== b.z > point.z;
    if (crosses && point.x < ((b.x - a.x) * (point.z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

function distanceToPolygonEdges(point: Point2, polygon: readonly Point2[]): number {
  let best = Infinity;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const a = polygon[j];
    const b = polygon[i];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lengthSq = dx * dx + dz * dz;
    const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / lengthSq));
    const dist = Math.hypot(point.x - (a.x + dx * t), point.z - (a.z + dz * t));
    if (dist < best) best = dist;
  }
  return best;
}

/** 线段与轴对齐矩形相交长度（Liang–Barsky 裁剪）。 */
function segmentBoxOverlapLength(from: Point2, to: Point2, box: Box2): number {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  let t0 = 0;
  let t1 = 1;
  const clip = (p: number, q: number): boolean => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };
  if (!clip(-dx, from.x - box.minX)) return 0;
  if (!clip(dx, box.maxX - from.x)) return 0;
  if (!clip(-dz, from.z - box.minZ)) return 0;
  if (!clip(dz, box.maxZ - from.z)) return 0;
  return Math.max(0, t1 - t0) * Math.hypot(dx, dz);
}

/** 出檐单侧挑出宽度（米）：悬山挑檐 ×1.15，再按博风板加 0.5 m。 */
export function eaveOverhang(building: Building): number {
  const roof = building.historical?.roof;
  if (!roof) return 0;
  const factor = roof.form === "overhang" ? EAVE_OVERHANG_FACTOR : 1;
  return roof.eavesDepth * factor + EAVE_GABLE_OVER;
}

function streetWidthOf(edge: { width: number; streetClass?: StreetClass }): number {
  const rule = edge.streetClass ? NORTHERN_SONG_STREETS[edge.streetClass] : null;
  const sidewalk = rule ? rule.sidewalk : 0;
  return edge.width + sidewalk * 2;
}

/** 一条建筑—街道对照记录：出檐挑出宽度与所在街道宽度的原始量值。 */
export interface EaveStreetRatio {
  buildingId: string;
  archetype: string;
  streetClass: StreetClass;
  /** 街道全宽 = 车行道 edge.width + 两侧人行道 sidewalk（NORTHERN_SONG_STREETS）。 */
  streetWidth: number;
  /** 只算车行道时 edge.width。 */
  carriagewayWidth: number;
  overhang: number;
  ratio: number;
}

/** 逐栋算出檐 / 街宽。streetClass 与宽度都来自建筑 frontageRoadId 指向的那条 RoadEdge。 */
export function measureEaveRatios(town: TownWorld): EaveStreetRatio[] {
  const roads = new Map(town.roads.edges.map((edge) => [edge.id, edge]));
  const out: EaveStreetRatio[] = [];
  for (const building of town.buildings) {
    const data = building.historical;
    if (!data || !data.frontageRoadId) continue;
    const edge = roads.get(data.frontageRoadId);
    if (!edge) continue;
    const streetWidth = streetWidthOf(edge);
    const overhang = eaveOverhang(building);
    out.push({
      buildingId: building.id,
      archetype: data.archetype,
      streetClass: edge.streetClass ?? "connector",
      streetWidth,
      carriagewayWidth: edge.width,
      overhang,
      ratio: streetWidth > 0 ? overhang / streetWidth : 0,
    });
  }
  return out;
}

function issue(
  code: SpatialIssueCode,
  severity: SpatialSeverity,
  subjectId: string,
  otherIds: string[],
  position: Point2,
  measure: number,
  note: string,
): SpatialIssue {
  return { code, severity, subjectId, otherIds, position: { x: position.x, z: position.z }, measure, note };
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * ① 建筑侵入道路。
 * 判据：建筑外接矩形的 16 个轮廓采样点到任一条 RoadEdge 中心折线的距离 < 车行道净宽 / 2，
 * 则侵入车行道，measure = 车行道半宽 − 最近距离（最大值）。轮廓不侵入但把外接矩形按出檐宽度
 * 膨胀后侵入者，记为 warn「仅出檐压路」，这是 6.1 出檐偏大在空间上的直接后果。
 */
function auditRoadIntrusion(town: TownWorld): SpatialIssue[] {
  const out: SpatialIssue[] = [];
  for (const building of town.buildings) {
    const box = buildingBox(building);
    const outline = sampleBoxOutline(box);
    const overhang = eaveOverhang(building);
    const eaveOutline = overhang > 0 ? sampleBoxOutline(buildingBox(building, overhang)) : [];
    let wallWorst = { measure: 0, roadId: "", point: { x: building.position.x, z: building.position.z } };
    let eaveWorst = { measure: 0, roadId: "", point: { x: building.position.x, z: building.position.z } };
    for (const edge of town.roads.edges) {
      if (edge.points.length < 2) continue;
      const half = edge.width / 2;
      const polyline = edge.points;
      for (const point of outline) {
        const penetration = half - distanceToPolyline(point, polyline);
        if (penetration > wallWorst.measure) {
          wallWorst = { measure: penetration, roadId: edge.id, point };
        }
      }
      for (const point of eaveOutline) {
        const penetration = half - distanceToPolyline(point, polyline);
        if (penetration > eaveWorst.measure) {
          eaveWorst = { measure: penetration, roadId: edge.id, point };
        }
      }
    }
    if (wallWorst.measure > EPS) {
      out.push(
        issue(
          "building-in-road",
          wallWorst.measure > 1 ? "error" : "warn",
          building.id,
          [wallWorst.roadId],
          wallWorst.point,
          round(wallWorst.measure),
          `墙体侵入车行道 ${round(wallWorst.measure)} m（车行道 ${round(
            town.roads.edges.find((edge) => edge.id === wallWorst.roadId)?.width ?? 0,
          )} m）`,
        ),
      );
    } else if (eaveWorst.measure > EPS) {
      const edge = town.roads.edges.find((item) => item.id === eaveWorst.roadId);
      out.push(
        issue(
          "building-in-road",
          "warn",
          building.id,
          [eaveWorst.roadId],
          eaveWorst.point,
          round(eaveWorst.measure),
          `仅出檐压路 ${round(eaveWorst.measure)} m：挑出 ${round(overhang)} m，车行道 ${round(
            edge?.width ?? 0,
          )} m，街全宽 ${round(edge ? streetWidthOf(edge) : 0)} m`,
        ),
      );
    }
  }
  return out;
}

/**
 * ② 建筑越界。判据：建筑轮廓采样点落在地块 polygon / 街区 polygon / 城墙 bounds 之外，
 * measure = 该点到最近边界线的距离（越界深度，米）。地块与街区在地块层全是轴对齐矩形，
 * 但这里不假设矩形成立，一律按多边形处理。
 */
/** 门前石阶在建筑本地系的盒子（+z 为正面）转成世界轴对齐外接框。 */
function stepBox(building: Building, step: EntranceStep): Box2 {
  const cos = Math.cos(building.rotation);
  const sin = Math.sin(building.rotation);
  const cx = building.position.x + step.x * cos + step.z * sin;
  const cz = building.position.z - step.x * sin + step.z * cos;
  const halfX = (Math.abs(cos) * step.width + Math.abs(sin) * step.depth) / 2;
  const halfZ = (Math.abs(sin) * step.width + Math.abs(cos) * step.depth) / 2;
  return { minX: cx - halfX, maxX: cx + halfX, minZ: cz - halfZ, maxZ: cz + halfZ };
}

/**
 * 石阶压到路缘 0.25 m 以内算铺装容差（人行道与排水沟本身就占这一带），
 * 再往里才算真踩进车行道。
 */
const STAIR_ROAD_TOLERANCE = 0.25;

/**
 * 门前石阶不许踩进车行道。石阶计划与渲染器同源（planEntranceSteps），所以这条判的是真几何，
 * 不是另算一套近似。台基底面恒在 y = 0，因此不存在悬空或埋地的情形。
 */
function auditStairPlacement(town: TownWorld): SpatialIssue[] {
  const out: SpatialIssue[] = [];
  for (const building of town.buildings) {
    const data = building.historical;
    // 只有汴京管线画门前石阶；现代管线没有这一步，别凭空报。
    if (!data || data.compound) continue;
    const open = data.facade.storefrontEnabled && ARCHETYPE_RULES[data.archetype].storefront;
    // 一栋楼只报一次：两级踏跺同一道门，报两条只会把清单撑长。
    let worst = { measure: 0, roadId: "", point: { x: building.position.x, z: building.position.z }, width: 0, depth: 0 };
    for (const step of planEntranceSteps({ width: building.width, depth: building.depth, open })) {
      const outline = sampleBoxOutline(stepBox(building, step));
      for (const edge of town.roads.edges) {
        if (edge.points.length < 2) continue;
        const half = edge.width / 2;
        for (const point of outline) {
          const penetration = half - distanceToPolyline(point, edge.points);
          if (penetration > worst.measure) {
            worst = { measure: penetration, roadId: edge.id, point, width: step.width, depth: step.depth };
          }
        }
      }
    }
    if (worst.measure <= STAIR_ROAD_TOLERANCE) continue;
    out.push(
      issue(
        "stair-placement",
        worst.measure > 0.6 ? "error" : "warn",
        building.id,
        [worst.roadId],
        worst.point,
        round(worst.measure),
        `门前石阶侵入车行道 ${round(worst.measure)} m（阶宽 ${round(worst.width)} m，进深 ${round(
          worst.depth,
        )} m）`,
      ),
    );
  }
  return out;
}


function auditContainment(town: TownWorld): SpatialIssue[] {
  const out: SpatialIssue[] = [];
  const parcels = new Map(town.parcels.map((parcel) => [parcel.id, parcel]));
  const blocks = new Map(town.blocks.map((block) => [block.id, block]));
  const bounds = town.bounds;
  for (const building of town.buildings) {
    const outline = sampleBoxOutline(buildingBox(building));
    const parcel = parcels.get(building.parcelId);
    const block = blocks.get(building.blockId);
    const targets: Array<{ label: string; polygon: readonly Point2[] | null; limit: number }> = [
      { label: "地块", polygon: parcel ? parcel.polygon : null, limit: 0.2 },
      { label: "街区", polygon: block ? block.polygon : null, limit: 0.6 },
      {
        label: "城墙",
        polygon: [
          { x: bounds.minX, z: bounds.minZ },
          { x: bounds.maxX, z: bounds.minZ },
          { x: bounds.maxX, z: bounds.maxZ },
          { x: bounds.minX, z: bounds.maxZ },
        ],
        limit: 0,
      },
    ];
    for (const target of targets) {
      if (!target.polygon || target.polygon.length < 3) continue;
      let worst = 0;
      let worstPoint: Point2 = { x: building.position.x, z: building.position.z };
      for (const point of outline) {
        if (pointInPolygon(point, target.polygon)) continue;
        const depth = distanceToPolygonEdges(point, target.polygon);
        if (depth > worst) {
          worst = depth;
          worstPoint = point;
        }
      }
      if (worst <= target.limit) continue;
      out.push(
        issue(
          "building-out-of-lot",
          worst > 1 ? "error" : "warn",
          building.id,
          [target.label === "地块" ? building.parcelId : target.label === "街区" ? building.blockId : "town-bounds"],
          worstPoint,
          round(worst),
          `${target.label}越界 ${round(worst)} m（轮廓 ${round(building.width)} × ${round(building.depth)} m 的角点落在边界外）`,
        ),
      );
    }
  }
  return out;
}

/**
 * 组团院墙与影壁的外接矩形：局部系矩形按建筑 rotation 换到世界系。历史建筑的 rotation
 * 只取 0 / ±π/2 / π，所以 |cos| / |sin| 换轴即可得到 AABB，与 buildingBox 同一套保守口径。
 * 院墙此前不在障碍表里，是审计自己申报的盲区（③ 只能看见道具与单体建筑）。
 */
export function compoundWallBoxes(building: Building): Array<{ id: string; ownerId: string; box: Box2 }> {
  const compound: CompoundMassing | undefined = building.historical?.compound;
  if (!compound) return [];
  const cos = Math.cos(building.rotation);
  const sin = Math.sin(building.rotation);
  const ax = Math.abs(cos);
  const az = Math.abs(sin);
  const out: Array<{ id: string; ownerId: string; box: Box2 }> = [];
  for (let index = 0; index < compound.parts.length; index += 1) {
    const part = compound.parts[index];
    if (part.role !== "perimeter-wall" && part.role !== "screen-wall") continue;
    const cx = building.position.x + part.x * cos + part.z * sin;
    const cz = building.position.z - part.x * sin + part.z * cos;
    const halfX = (ax * part.width + az * part.depth) / 2;
    const halfZ = (az * part.width + ax * part.depth) / 2;
    out.push({
      id: `${building.id}:${part.role}:${index}`,
      ownerId: building.id,
      box: { minX: cx - halfX, maxX: cx + halfX, minZ: cz - halfZ, maxZ: cz + halfZ },
    });
  }
  return out;
}

/**
 * ③ 门口被堵。判据：以建筑入口为原点、沿外法向撒一条 1.8 m 宽 × 3 m 深的净空走廊，
 * 其它建筑的外接矩形或道具的外接圆（树按树冠，其余按底面）与之相交即算占用；
 * measure = 沿法向的占用深度（米，3 表示整条走廊被占满）。
 */
function auditDoorClearance(town: TownWorld): SpatialIssue[] {
  const out: SpatialIssue[] = [];
  const obstacles: Array<{ id: string; kind: string; radius: number; point: Point2 }> = [];
  for (const prop of town.props) {
    const radius = (CANOPY_RADIUS[prop.kind] ?? PROP_FOOTPRINT_RADIUS[prop.kind] ?? 0) * prop.scale;
    if (radius <= 0) continue;
    obstacles.push({ id: prop.id, kind: prop.kind, radius, point: { x: prop.position.x, z: prop.position.z } });
  }
  // 单体建筑与组团院墙同在一张表里；院墙跳过自身建筑，免得自己的门被自己的墙判堵。
  const blockers: Array<{ id: string; kind: string; ownerId?: string; box: Box2 }> = [
    ...town.buildings.map((building) => ({ id: building.id, kind: "building", box: buildingBox(building) })),
    ...town.buildings.flatMap((building) =>
      compoundWallBoxes(building).map((wall) => ({
        id: wall.id,
        kind: "compound-wall",
        ownerId: wall.ownerId,
        box: wall.box,
      })),
    ),
  ];
  for (const building of town.buildings) {
    const dir = outwardOf(building);
    const side = { x: -dir.z, z: dir.x };
    const entry = { x: building.entrance.x, z: building.entrance.z };
    let worst = { measure: 0, id: "", kind: "building", point: entry, clearance: 0 };
    for (const other of blockers) {
      if (other.id === building.id) continue;
      if (other.ownerId === building.id) continue;
      const corners: Point2[] = sampleBoxOutline(other.box).filter((_, index) => index % 4 === 0);
      let minU = Infinity;
      let maxU = -Infinity;
      let minV = Infinity;
      let maxV = -Infinity;
      for (const corner of corners) {
        const rx = corner.x - entry.x;
        const rz = corner.z - entry.z;
        const u = rx * dir.x + rz * dir.z;
        const v = rx * side.x + rz * side.z;
        minU = Math.min(minU, u);
        maxU = Math.max(maxU, u);
        minV = Math.min(minV, v);
        maxV = Math.max(maxV, v);
      }
      if (maxU <= EPS || minU >= DOOR_CORRIDOR_DEPTH) continue;
      if (minV >= DOOR_CORRIDOR_WIDTH / 2 || maxV <= -DOOR_CORRIDOR_WIDTH / 2) continue;
      const depth = DOOR_CORRIDOR_DEPTH - Math.min(Math.max(minU, 0), DOOR_CORRIDOR_DEPTH);
      if (depth > worst.measure) worst = { measure: depth, id: other.id, kind: other.kind, point: entry, clearance: Math.max(0, minU) };
    }
    for (const obstacle of obstacles) {
      const rx = obstacle.point.x - entry.x;
      const rz = obstacle.point.z - entry.z;
      const u = rx * dir.x + rz * dir.z;
      const v = rx * side.x + rz * side.z;
      if (Math.abs(v) - obstacle.radius >= DOOR_CORRIDOR_WIDTH / 2) continue;
      const near = u - obstacle.radius;
      if (near >= DOOR_CORRIDOR_DEPTH || u + obstacle.radius <= 0) continue;
      const depth = DOOR_CORRIDOR_DEPTH - Math.min(Math.max(near, 0), DOOR_CORRIDOR_DEPTH);
      if (depth > worst.measure) {
        worst = {
          measure: depth,
          id: obstacle.id,
          kind: obstacle.kind,
          point: { x: obstacle.point.x, z: obstacle.point.z },
          clearance: Math.max(0, near),
        };
      }
    }
    if (worst.measure <= EPS) continue;
    // 树冠 / 邻栋这类硬障碍压住门口就升 error；商铺门前本该有的家具（柜台、货架、幌子、长凳）按 warn 记。
    const hard = worst.kind === "building" || isCanopyKind(worst.kind);
    out.push(
      issue(
        "door-blocked",
        (hard && worst.measure > 1.2) || worst.measure > 2.4 ? "error" : "warn",
        building.id,
        [worst.id],
        worst.point,
        round(worst.measure),
        `门口净空走廊被 ${worst.id}（${worst.kind}）占用 ${round(worst.measure)} m（剩余净空 ${round(worst.clearance)} m）`,
      ),
    );
  }
  return out;
}

/** 树冠类道具（它们的半径来自叶团几何，不是底面）。 */
function isCanopyKind(kind: string): boolean {
  return Object.prototype.hasOwnProperty.call(CANOPY_RADIUS, kind);
}

interface SolidBox {
  /** 所属建筑 id（组团部件也归到它所在的院址）。 */
  id: string;
  /** 部件角色；普通建筑记 "building"。 */
  label: string;
  box: Box2;
}

/**
 * 实心体集合：普通建筑取本体矩形；组团（四合院 / 衙门 / 学堂 / 寺庙）取每个非 walkable 且高 ≥ 1.5 m 的部件。
 * 院墙围出来的院子本身是可通行的，把整块院址当实心体会把合法的门洞进深误判成穿墙，所以这里按部件算。
 */
function solidBoxes(town: TownWorld): SolidBox[] {
  const out: SolidBox[] = [];
  for (const building of town.buildings) {
    const compound = building.historical?.compound;
    if (!compound) {
      out.push({ id: building.id, label: "building", box: buildingBox(building) });
      continue;
    }
    const cos = Math.cos(building.rotation);
    const sin = Math.sin(building.rotation);
    for (const part of compound.parts) {
      if (part.walkable || part.height < 1.5) continue;
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const corner of [
        { x: part.x - part.width / 2, z: part.z - part.depth / 2 },
        { x: part.x + part.width / 2, z: part.z - part.depth / 2 },
        { x: part.x + part.width / 2, z: part.z + part.depth / 2 },
        { x: part.x - part.width / 2, z: part.z + part.depth / 2 },
      ]) {
        const x = building.position.x + corner.x * cos + corner.z * sin;
        const z = building.position.z - corner.x * sin + corner.z * cos;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minZ = Math.min(minZ, z);
        maxZ = Math.max(maxZ, z);
      }
      out.push({ id: building.id, label: part.role, box: { minX, maxX, minZ, maxZ } });
    }
  }
  return out;
}

/**
 * ④ 树穿建筑。判据：树冠外接圆（半径取自 prop-parts.ts 的叶团几何 × scale）与实心体矩形相交，
 * 即 圆心到矩形的距离 < 半径，measure = 半径 − 距离（米，即穿入深度）。组团按院墙 / 殿屋等部件判定，
 * 站在院子里的树不算穿建筑。
 */
function auditTreesInBuildings(town: TownWorld): SpatialIssue[] {
  const out: SpatialIssue[] = [];
  const buildingBoxes = solidBoxes(town);
  for (const prop of town.props) {
    const base = CANOPY_RADIUS[prop.kind];
    if (!base) continue;
    const radius = base * prop.scale;
    let worst = { measure: 0, id: "", label: "" };
    for (const other of buildingBoxes) {
      const gap = distancePointToBox(prop.position, other.box);
      const penetration = radius - gap;
      if (penetration > worst.measure) worst = { measure: penetration, id: other.id, label: other.label };
    }
    if (worst.measure <= EPS) continue;
    out.push(
      issue(
        "tree-in-building",
        worst.measure > 0.5 ? "error" : "warn",
        prop.id,
        [worst.id],
        { x: prop.position.x, z: prop.position.z },
        round(worst.measure),
        `${prop.kind} 树冠半径 ${round(radius)} m 穿入 ${worst.label} ${round(worst.measure)} m`,
      ),
    );
  }
  return out;
}

/**
 * ⑤ 人物穿墙。判据：步行网里 street / alley / riverside / plaza / entrance-connector / dock-connector
 * 的每一段与实心体矩形相交，measure = 该段落在矩形内的长度（米）。实心体按 solidBoxes：
 * 普通建筑本体 + 组团里非 walkable 的院墙 / 影壁 / 殿屋，门洞与院子留空，所以穿门进院不算穿墙。
 * courtyard 边是院内的自有通道、bridge 边在桥面层，两者不参与判定。
 */
function auditPedestrianThroughWalls(walkNetwork: WalkNetwork | null, town: TownWorld): SpatialIssue[] {
  if (!walkNetwork) return [];
  const buildingBoxes = solidBoxes(town);
  const worst = new Map<string, { measure: number; point: Point2; edgeId: string; buildingId: string; label: string }>();
  const skip: ReadonlySet<WalkEdge["kind"]> = new Set(["courtyard", "bridge"]);
  for (const edge of walkNetwork.edges) {
    if (skip.has(edge.kind)) continue;
    for (let index = 0; index < edge.points.length - 1; index += 1) {
      const from = edge.points[index];
      const to = edge.points[index + 1];
      for (const target of buildingBoxes) {
        const length = segmentBoxOverlapLength(from, to, target.box);
        if (length <= EPS) continue;
        const key = `${edge.id}|${target.id}`;
        const previous = worst.get(key);
        if (previous && previous.measure >= length) continue;
        worst.set(key, {
          measure: length,
          point: { x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 },
          edgeId: edge.id,
          buildingId: target.id,
          label: target.label,
        });
      }
    }
  }
  return [...worst.values()].map((entry) =>
    issue(
      "pedestrian-through-wall",
      entry.measure > 1 ? "error" : "warn",
      entry.edgeId,
      [entry.buildingId],
      entry.point,
      round(entry.measure),
      `行人边 ${entry.edgeId} 穿过 ${entry.label === "building" ? "建筑" : entry.label}（${entry.buildingId}）${round(entry.measure)} m`,
    ),
  );
}

function hullCorners(prop: TownProp, halfBeam: number, halfLength: number): Point2[] {
  const cos = Math.cos(prop.rotation);
  const sin = Math.sin(prop.rotation);
  const out: Point2[] = [];
  for (const [lx, lz] of [
    [-halfBeam, -halfLength],
    [halfBeam, -halfLength],
    [halfBeam, halfLength],
    [-halfBeam, halfLength],
  ]) {
    out.push({
      x: prop.position.x + lx * cos + lz * sin,
      z: prop.position.z - lx * sin + lz * cos,
    });
  }
  return out;
}

function berthBox(slot: DockingSlot): Box2 {
  const cos = Math.cos(slot.berth.heading);
  const sin = Math.sin(slot.berth.heading);
  const halfWidth = slot.berth.berthWidth / 2;
  const halfLength = slot.berth.berthLength / 2;
  const points: Point2[] = [];
  for (const [lx, lz] of [
    [-halfWidth, -halfLength],
    [halfWidth, -halfLength],
    [halfWidth, halfLength],
    [-halfWidth, halfLength],
  ]) {
    points.push({
      x: slot.berth.position.x + lx * cos + lz * sin,
      z: slot.berth.position.z - lx * sin + lz * cos,
    });
  }
  return boxFromPoints(points);
}

/**
 * ⑥ 船穿码头。两条判据。
 * (a) 系泊船体的四个角（半宽 1.05 m / 半长 3.4 m，按 prop.rotation 旋转）越过水岸线——
 *     riverDistance(角点) > river.width / 2，measure = 越线深度；这代表船体插进驳岸 / 码头。
 * (b) 两个泊位（DockingSlot.berth，heading + berthLength × berthWidth）互相重叠，measure = 重叠深度。
 */
function auditBoatsAtDocks(town: TownWorld, waterway: WaterwayNetwork | null): SpatialIssue[] {
  const out: SpatialIssue[] = [];
  const river = town.river;
  if (river) {
    for (const prop of town.props) {
      if (prop.kind !== "boat") continue;
      let worst = 0;
      let worstPoint: Point2 = { x: prop.position.x, z: prop.position.z };
      for (const corner of hullCorners(prop, BOAT_HALF_BEAM * prop.scale, BOAT_HALF_LENGTH * prop.scale)) {
        const depth = riverDistance(river, corner) - river.width / 2;
        if (depth > worst) {
          worst = depth;
          worstPoint = corner;
        }
      }
      if (worst <= EPS) continue;
      out.push(
        issue(
          "boat-in-dock",
          "warn",
          prop.id,
          ["river-edge"],
          worstPoint,
          round(worst),
          `船体越过水岸线 ${round(worst)} m（插进驳岸/码头一侧）`,
        ),
      );
    }
  }
  if (waterway) {
    const slots = waterway.slots;
    for (let i = 0; i < slots.length; i += 1) {
      for (let j = i + 1; j < slots.length; j += 1) {
        const a = slots[i];
        const b = slots[j];
        if (a.dockId === b.dockId) continue;
        const boxA = berthBox(a);
        const boxB = berthBox(b);
        if (!boxesOverlap(boxA, boxB)) continue;
        const depth = boxOverlapDepth(boxA, boxB);
        if (depth <= EPS) continue;
        out.push(
          issue(
            "boat-in-dock",
            "error",
            a.id,
            [b.id],
            boxCentre(boxA),
            round(depth),
            `泊位 ${a.id}（${a.dockId}）与 ${b.id}（${b.dockId}）重叠 ${round(depth)} m`,
          ),
        );
      }
    }
    // 系船柱是既有道具（river-bank-generator 每个码头一颗），落进泊位船体投影里
    // 就会被靠泊的船压住 —— 这是 6.4「船与码头」原先只证了一半的那一半。
    for (const prop of town.props) {
      if (prop.kind !== "mooring-post") continue;
      for (const slot of slots) {
        const box = berthBox(slot);
        const { x, z } = prop.position;
        if (x <= box.minX || x >= box.maxX || z <= box.minZ || z >= box.maxZ) continue;
        const room = Math.min(x - box.minX, box.maxX - x, z - box.minZ, box.maxZ - z);
        out.push(
          issue(
            "boat-in-dock",
            "warn",
            prop.id,
            [slot.id],
            { x, z },
            round(room),
            `系船柱落在泊位 ${slot.id}（${slot.dockId}）的船体投影内，入深 ${round(room)} m`,
          ),
        );
        break;
      }
    }
  }
  return out;
}

function bridgeDeckBox(bridge: { center: { x: number; z: number }; deckWidth: number; start: { x: number; z: number }; end: { x: number; z: number } }): Box2 {
  return {
    minX: bridge.center.x - bridge.deckWidth / 2,
    maxX: bridge.center.x + bridge.deckWidth / 2,
    minZ: Math.min(bridge.start.z, bridge.end.z),
    maxZ: Math.max(bridge.start.z, bridge.end.z),
  };
}

/**
 * ⑦ 桥与河道衔接。判据（逐桥）：
 * (a) 引桥街宽与桥面净宽之差：streetClass = "bridge-approach" 且宽度不等于 deckWidth 的邻近街道，
 *     measure = |街道宽 − 桥面净宽|；桥台必须落在岸上而不是水里，
 *     (b) 桥端距河道中心线的距离 − river.width / 2 < 1 m 时 measure = 1 − 该间隙；
 * (c) 桥墩落在水面内 measure = 入水深度；
 * (d) 桥面矩形压在建筑外接矩形上 measure = 重叠深度；
 * (e) 桥面矩形压在某泊位上 measure = 重叠深度。
 */
function auditBridgeSeams(town: TownWorld, waterway: WaterwayNetwork | null): SpatialIssue[] {
  const out: SpatialIssue[] = [];
  const river = town.river;
  if (!river || !town.bridges) return out;
  const buildingBoxes = town.buildings.map((building) => ({ id: building.id, box: buildingBox(building) }));
  for (const bridge of town.bridges) {
    const deck = bridgeDeckBox(bridge);
    let approach = 0;
    let approachId = "";
    for (const edge of town.roads.edges) {
      if (edge.streetClass !== "bridge-approach") continue;
      if (Math.abs(edge.width - bridge.deckWidth) <= EPS) continue;
      if (distanceToPolyline(bridge.center, edge.points) > bridge.span) continue;
      const gap = Math.abs(edge.width - bridge.deckWidth);
      if (gap > approach) {
        approach = gap;
        approachId = edge.id;
      }
    }
    if (approach > EPS) {
      out.push(
        issue(
          "bridge-river-seam",
          "warn",
          bridge.id,
          [approachId],
          bridge.center,
          round(approach),
          `引桥街宽 ${round(bridge.deckWidth + approach)} m 与桥面净宽 ${round(bridge.deckWidth)} m 差 ${round(approach)} m`,
        ),
      );
    }
    const abutment = Math.min(
      riverDistance(river, bridge.start) - river.width / 2,
      riverDistance(river, bridge.end) - river.width / 2,
    );
    if (abutment < 1) {
      out.push(
        issue(
          "bridge-river-seam",
          "error",
          bridge.id,
          ["river-edge"],
          abutment < 0 ? bridge.start : bridge.center,
          round(1 - abutment),
          `桥台距水岸线只有 ${round(abutment)} m（< 1 m 落岸余量）`,
        ),
      );
    }
    for (const pier of bridge.piers) {
      const depth = river.width / 2 - riverDistance(river, pier);
      if (depth <= EPS) continue;
      out.push(
        issue(
          "bridge-river-seam",
          "error",
          bridge.id,
          ["pier"],
          pier,
          round(depth),
          `桥墩入水 ${round(depth)} m`,
        ),
      );
    }
    for (const target of buildingBoxes) {
      if (!boxesOverlap(deck, target.box)) continue;
      const depth = boxOverlapDepth(deck, target.box);
      if (depth <= EPS) continue;
      out.push(
        issue(
          "bridge-river-seam",
          "error",
          bridge.id,
          [target.id],
          boxCentre(deck),
          round(depth),
          `桥面压在建筑 ${target.id} 上 ${round(depth)} m`,
        ),
      );
    }
    if (waterway) {
      for (const slot of waterway.slots) {
        const box = berthBox(slot);
        if (!boxesOverlap(deck, box)) continue;
        const depth = boxOverlapDepth(deck, box);
        if (depth <= EPS) continue;
        out.push(
          issue(
            "bridge-river-seam",
            "error",
            bridge.id,
            [slot.id],
            boxCentre(box),
            round(depth),
            `泊位 ${slot.id} 落在桥面投影内 ${round(depth)} m`,
          ),
        );
      }
    }
  }
  return out;
}

/**
 * ⑨ 院墙与门楼错位。判据（逐组团）：
 * (a) 前院墙外表面与门楼外表面沿 z 的差 > 0.12 m；
 * (b) 两段前墙之间留下的缺口宽度与门楼宽度之差 > 0.06 m；
 * (c) 院墙中段没有落在院墙边界线上（偏离 > 半墙厚 + 0.06）；
 * (d) role = "gate" 的主入口点不在门楼矩形内（距离 > 0.5 m）。
 */
function auditCompoundWalls(town: TownWorld): SpatialIssue[] {
  const out: SpatialIssue[] = [];
  const WALL_THICKNESS = 0.32;
  for (const building of town.buildings) {
    const compound: CompoundMassing | undefined = building.historical?.compound;
    if (!compound) continue;
    const walls = compound.parts.filter((part) => part.role === "perimeter-wall");
    const gate = compound.parts.find((part) => part.role === "gate");
    if (walls.length === 0 || !gate) continue;
    const front = walls.filter((part) => part.z > EPS);
    if (front.length === 2) {
      const wallOuter = Math.max(...front.map((part) => part.z + part.depth / 2));
      const gateOuter = gate.z + gate.depth / 2;
      const offset = Math.abs(wallOuter - gateOuter);
      if (offset > 0.12) {
        out.push(
          issue(
            "compound-wall-misaligned",
            "warn",
            building.id,
            [],
            { x: building.position.x, z: building.position.z },
            round(offset),
            `门楼外表面与院墙外表面错位 ${round(offset)} m`,
          ),
        );
      }
      const left = front.find((part) => part.x < 0);
      const right = front.find((part) => part.x > 0);
      if (left && right) {
        const gap = right.x - right.width / 2 - (left.x + left.width / 2);
        const mismatch = Math.abs(gap - gate.width);
        if (mismatch > 0.06) {
          out.push(
            issue(
              "compound-wall-misaligned",
              "error",
              building.id,
              [],
              { x: building.position.x, z: building.position.z },
              round(mismatch),
              `院墙缺口 ${round(gap)} m 与门楼宽 ${round(gate.width)} m 差 ${round(mismatch)} m`,
            ),
          );
        }
      }
    }
    const halfWidth = compound.yard.width / 2;
    const halfDepth = compound.yard.depth / 2;
    for (const wall of walls) {
      const deviation = Math.min(
        Math.abs(Math.abs(wall.x) - halfWidth),
        Math.abs(Math.abs(wall.z) - halfDepth),
      );
      if (deviation > WALL_THICKNESS / 2 + 0.06) {
        out.push(
          issue(
            "compound-wall-misaligned",
            "warn",
            building.id,
            [],
            { x: building.position.x, z: building.position.z },
            round(deviation),
            `一段院墙距院墙边界线 ${round(deviation)} m（院墙未闭合）`,
          ),
        );
        break;
      }
    }
    const mainGate = compound.entrances.find((entrance) => entrance.role === "gate");
    if (mainGate) {
      const dx = Math.max(Math.abs(mainGate.x - gate.x) - gate.width / 2, 0);
      const dz = Math.max(Math.abs(mainGate.z - gate.z) - gate.depth / 2, 0);
      const gap = Math.hypot(dx, dz);
      if (gap > 0.5) {
        out.push(
          issue(
            "compound-wall-misaligned",
            "error",
            building.id,
            [],
            { x: building.position.x, z: building.position.z },
            round(gap),
            `主入口点落在门楼矩形外 ${round(gap)} m`,
          ),
        );
      }
    }
  }
  return out;
}

const CODE_ORDER: SpatialIssueCode[] = [
  "building-in-road",
  "building-out-of-lot",
  "door-blocked",
  "tree-in-building",
  "pedestrian-through-wall",
  "boat-in-dock",
  "bridge-river-seam",
  "stair-placement",
  "compound-wall-misaligned",
];

/** 九类全跑一遍。缺失 walkNetwork / waterway 时对应类别不判定（见 SPATIAL_COVERAGE）。 */
export function auditTown(input: SpatialAuditInput): SpatialIssue[] {
  const { town } = input;
  const walkNetwork = input.walkNetwork ?? null;
  const waterway = input.waterway ?? null;
  const issues: SpatialIssue[] = [
    ...auditRoadIntrusion(town),
    ...auditContainment(town),
    ...auditDoorClearance(town),
    ...auditTreesInBuildings(town),
    ...auditPedestrianThroughWalls(walkNetwork, town),
    ...auditBoatsAtDocks(town, waterway),
    ...auditBridgeSeams(town, waterway),
    ...auditStairPlacement(town),
    ...auditCompoundWalls(town),
  ];
  return issues.sort((a, b) => {
    const byCode = CODE_ORDER.indexOf(a.code) - CODE_ORDER.indexOf(b.code);
    if (byCode !== 0) return byCode;
    if (b.measure !== a.measure) return b.measure - a.measure;
    return a.subjectId.localeCompare(b.subjectId);
  });
}

export interface SpatialAuditCount {
  code: SpatialIssueCode;
  count: number;
  /** 去重后的主体数（建筑类 = 栋数，其余 = 涉及对象数）。 */
  subjectCount: number;
  error: number;
  warn: number;
}

export interface SpatialAuditReport {
  issues: SpatialIssue[];
  counts: SpatialAuditCount[];
  coverage: readonly SpatialCheckCoverage[];
}

/** 按九类汇总；没有命中的类别也占一行，count = 0。 */
export function summarizeSpatialAudit(issues: readonly SpatialIssue[]): SpatialAuditCount[] {
  return CODE_ORDER.map((code) => {
    const hits = issues.filter((entry) => entry.code === code);
    return {
      code,
      count: hits.length,
      subjectCount: new Set(hits.map((entry) => entry.subjectId)).size,
      error: hits.filter((entry) => entry.severity === "error").length,
      warn: hits.filter((entry) => entry.severity === "warn").length,
    };
  });
}

export function auditTownReport(input: SpatialAuditInput): SpatialAuditReport {
  const issues = auditTown(input);
  return { issues, counts: summarizeSpatialAudit(issues), coverage: SPATIAL_COVERAGE };
}
