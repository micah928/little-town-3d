import * as THREE from "three";
import type { Building } from "../../world/types";
import { NORTHERN_SONG_MATERIALS } from "../../data/styles/northern-song/material-config";
import { TIMBER_SYSTEM, type HistoricalArchetype } from "../../data/styles/northern-song/architecture-config";
import { COMPOUND_ARCHETYPES } from "../../world/historical-buildings/compound-massing-generator";
import type { CompoundPagoda, CompoundPart } from "../../world/types/compound-massing";
import { GeoBatch } from "../shared/geo-batch";
import {
  ROOF_THICKNESS,
  buildGableWallGeometry,
  buildRoofGeometry,
  planRoofBargeBoards,
  planRoofPurlins,
  planRoofRafters,
  roofMemberMatrix,
  roofMetrics,
  roofUndersideAt,
  type RoofForm,
  type RoofSpec,
} from "./roof-geometry";
import {
  eaveLineLevels,
  planDoorFrameClearance,
  planFacadeColumns,
  planFacadeWindowsBetweenColumns,
  planGablePosts,
  planStoreys,
  wallSegmentsAroundOpenings,
  type FacadeOpening,
} from "./facade-structure";
import { reportCompound } from "./structure-report";
import {
  addWindowGlow,
  childWindowGlowFrame,
  createWindowGlowFrame,
  createWindowGlowSink,
  type WindowGlowTarget,
} from "./window-glow";
import type {
  StructureBand,
  StructureBeam,
  StructureColumn,
  StructureEaveStrip,
  StructureOpening,
  StructureRidge,
  StructureWallSegment,
} from "./structure-check";

/**
 * The four landmark archetypes are compounds, not single halls. Where every part
 * stands is decided by the massing generator in the world layer; this module only
 * draws what it is told and keeps the eight shared material batches, so a whole
 * compound still costs one draw call per material.
 *
 * 地标与街屋共用同一套四层构造：主体结构（台基 / 柱网 / 额枋）→ 围护（墙按洞口分段）
 * → 屋顶（瓦面 + 檐口条 + 正脊）→ 装饰（门框、窗棂、柱础、门槛）。
 * 柱位、洞口与墙段全部来自 facade-structure.ts 的纯函数：组团自己再算一套，
 * 就会像审计 D-02 / D-03 / D-04 那样，同一条规则在两条路径上各错一次。
 */
export interface CompoundBatches {
  stone: GeoBatch;
  plaster: GeoBatch;
  brick: GeoBatch;
  timberDark: GeoBatch;
  timberWarm: GeoBatch;
  roof: GeoBatch;
  ridge: GeoBatch;
  interior: GeoBatch;
}

/** 厅堂类角色：门屋、正堂、厢房都是同一座"开间 + 门窗 + 坡顶"的体量，只是转身与门扇不同。 */
const HALL_ROLES: ReadonlySet<CompoundPart["role"]> = new Set([
  "gate",
  "main-hall",
  "side-hall",
  "servant-room",
  "kitchen",
  "storehouse",
  "stable",
  "study",
  "library",
  "lecture-hall",
  "classroom",
  "office",
  "waiting-hall",
  "yimen",
  "sutra-hall",
  "monk-cell",
  "dormitory",
]);

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const UNIT = new THREE.Vector3(1, 1, 1);

/** 台基顶面：柱脚、墙脚、门槛统一从这里起算，与街屋同一把尺子。 */
const PLINTH_TOP = 0.34;
/** 墙体厚度：围护层只认这一个数，洞口分段才不会与柱网错位。 */
const WALL_THICKNESS = 0.32;
/** 檐柱 / 承托柱截面、门框料宽、框与柱之间的净缝。 */
const COLUMN_WIDTH = 0.3;
const SUPPORT_WIDTH = 0.44;
const FRAME_WIDTH = 0.14;
const FRAME_GAP = 0.02;
/** 额枋：坐在柱头上，顶面贴住屋面板底，是"柱—枋—屋面"闭合的那一段。 */
const LINTEL_HEIGHT = 0.34;
/** 楼板边梁：下压柱头、上托上层柱，二层才有"楼板"可读。 */
const FLOOR_BEAM = 0.28;
/** 一层门高上限，以及二层窗台 / 窗洞上限。 */
const DOOR_MAX = 2.9;
const WINDOW_SILL = 0.95;
const WINDOW_MAX = 1.04;
/** 塔身每层洞口：正面板门，其余三面直棂窗。 */
const PAGODA_DOOR = { width: 1.0, height: 1.9 } as const;
const PAGODA_WINDOW = { width: 0.86, height: 1.16, sill: 0.95 } as const;
const PAGODA_WALL = 0.26;
/** 塔檐板伸出瓦口的距离：檐口条压在瓦口上，不再与屋面共面。 */
const EAVE_SLAB = 0.15;
/** 塔刹相轮的高度位置，按塔刹高度的比例给，塔刹总高仍由数据决定。 */
const FINIAL_RINGS = [0.5, 0.67, 0.84];
/** 屋面 / 院墙之间的净距：檐口贴着墙或与墙面共面都会出 z-fighting 条纹。 */
const WALL_GAP = 0.06;

/** 院墙占地的一份最小描述，屋面收檐与院墙让口都只读这三个数。 */
export interface WallBox {
  x: number;
  z: number;
  width: number;
  depth: number;
}

/** 从 [lo, hi] 里扣掉若干区间，返回剩下的分段（升序）。院墙按门屋让口用它。 */
export function subtractSpans(
  lo: number,
  hi: number,
  gaps: ReadonlyArray<readonly [number, number]>
): Array<[number, number]> {
  let spans: Array<[number, number]> = [[lo, hi]];
  for (const [gapLo, gapHi] of gaps) {
    const next: Array<[number, number]> = [];
    for (const [a, b] of spans) {
      if (gapHi <= a || gapLo >= b) {
        next.push([a, b]);
        continue;
      }
      if (gapLo > a) next.push([a, Math.min(gapLo, b)]);
      if (gapHi < b) next.push([Math.max(gapHi, a), b]);
    }
    spans = next;
  }
  return spans.filter(([a, b]) => b - a > 1e-6);
}

/**
 * 一块厅堂的檐口还能探出多少：分别给出「屋面外沿到院墙内皮」与「到院墙外皮」的余量。
 * rotation 只有 0 / π / ±π/2 三种，本地轴与世界轴因此是离散对应的，不需要矩阵。
 */
export function eaveRoomToWalls(
  walls: readonly WallBox[],
  x: number,
  z: number,
  rotation: number,
  halfWidth: number,
  halfDepth: number
): { inner: number; outer: number } {
  const turned = Math.abs(Math.sin(rotation)) > 0.5;
  const halfX = turned ? halfDepth : halfWidth;
  const halfZ = turned ? halfWidth : halfDepth;
  let inner = Number.POSITIVE_INFINITY;
  let outer = Number.POSITIVE_INFINITY;
  for (const wall of walls) {
    const alongX = wall.width > wall.depth;
    if (alongX) {
      if (Math.abs(x - wall.x) > wall.width / 2 + halfX) continue;
      const clear = Math.abs(z - wall.z) - wall.depth / 2 - halfZ;
      inner = Math.min(inner, clear);
      outer = Math.min(outer, clear + wall.depth);
    } else {
      if (Math.abs(z - wall.z) > wall.depth / 2 + halfZ) continue;
      const clear = Math.abs(x - wall.x) - wall.width / 2 - halfX;
      inner = Math.min(inner, clear);
      outer = Math.min(outer, clear + wall.width);
    }
  }
  return { inner, outer };
}

export function isCompoundArchetype(archetype: HistoricalArchetype): boolean {
  return COMPOUND_ARCHETYPES.has(archetype);
}

function trs(
  x: number,
  y: number,
  z: number,
  rotationY: number,
  sx: number,
  sy: number,
  sz: number
): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromAxisAngle(Y_AXIS, rotationY),
    new THREE.Vector3(sx, sy, sz)
  );
}

interface BlockShape {
  x: number;
  z: number;
  /** 正面（门所在的面）的宽度。 */
  width: number;
  /** 进深，山墙到山墙。 */
  depth: number;
  height: number;
  floors: number;
  form: RoofForm;
  /** 局部 +z 面的朝向：0 朝 +z、π 朝 -z、±π/2 朝 ±x。 */
  rotation: number;
  role: CompoundPart["role"];
}

/** 门洞宽度按角色给：门屋是穿堂（无扇），厅堂双扇板门，配房单扇门。 */
function doorOf(role: CompoundPart["role"], width: number): { width: number; leaves: 0 | 1 | 2 } {
  if (role === "gate" || role === "yimen") {
    return { width: Math.min(3.6, Math.max(2.2, width * 0.6)), leaves: 0 };
  }
  if (
    role === "main-hall" ||
    role === "side-hall" ||
    role === "lecture-hall" ||
    role === "sutra-hall" ||
    role === "library" ||
    role === "study"
  ) {
    return { width: Math.min(2.4, Math.max(1.6, width * 0.34)), leaves: 2 };
  }
  return { width: Math.min(1.6, Math.max(1.0, width * 0.34)), leaves: 1 };
}

/**
 * 椽檩的落点。渲染器传这一份，让椽与檩独立成批，好按相机距离整批开关
 * （判据见 roof-geometry.ts 的 ROOF_TIMBER_LOD）；不传就仍并进 timber 批次，
 * 批次构造与 Stage 10 完全一致——只排结构布局的调用方不需要知道这件事。
 */
export interface RoofTimberBatches {
  dark: GeoBatch;
  warm: GeoBatch;
}

export function buildCompound(
  building: Building,
  batches: CompoundBatches,
  roofTimber?: RoofTimberBatches,
  glowTarget?: WindowGlowTarget
): void {
  const data = building.historical;
  if (!data) return;
  const compound = data.compound;
  if (!compound) return;

  const wall =
    data.facade.wallMaterial === NORTHERN_SONG_MATERIALS.wallBrick ? batches.brick : batches.plaster;
  const timber =
    data.structure.timberColor === NORTHERN_SONG_MATERIALS.timberDark
      ? batches.timberDark
      : batches.timberWarm;
  const rafters =
    (data.structure.timberColor === NORTHERN_SONG_MATERIALS.timberDark
      ? roofTimber?.dark
      : roofTimber?.warm) ?? timber;
  const pitch = data.roof.pitch;
  const eaves = Math.max(0.55, data.roof.eavesDepth);

  const base = new THREE.Matrix4().compose(
    new THREE.Vector3(building.position.x, 0, building.position.z),
    new THREE.Quaternion().setFromAxisAngle(Y_AXIS, building.rotation),
    UNIT
  );
  const place = (batch: GeoBatch, x: number, y: number, z: number, sx: number, sy: number, sz: number) =>
    batch.addBox(base.clone().multiply(trs(x, y, z, 0, sx, sy, sz)));

  // 窗光与街屋同一条规矩：键只用 seed + buildingId + 窗种 + 本栋内的稳定序号，
  // 所以同一份组团数据每次生成同一组窗光。
  const glowFrame = createWindowGlowFrame(building.position.x, building.position.z, building.rotation);
  const glow = glowTarget
    ? createWindowGlowSink(glowTarget.seed, building.id, data.archetype, glowTarget.quads)
    : undefined;

  const roof = (
    x: number,
    y: number,
    z: number,
    width: number,
    depth: number,
    rise: number,
    form: RoofForm,
    rotationY = 0
  ): void => {
    const spec = { width, depth, rise, eaves, form };
    const geometry = buildRoofGeometry(spec);
    batches.roof.add(geometry, base.clone().multiply(trs(x, y, z, rotationY, 1, 1, 1)));
    geometry.dispose();
    if (form === "gable" || form === "overhang") {
      const gable = buildGableWallGeometry(spec);
      wall.add(gable, base.clone().multiply(trs(x, y, z, rotationY, 1, 1, 1)));
      gable.dispose();
    }
  };

  /** 一座门屋 / 厅堂 / 厢房：局部 +z 是正面，整座按 rotation 转身，四层依次落地。 */
  // 院墙要按门屋让口、屋面要按院墙收檐，两份清单取一次给 block / placePart 共用。
  const wallParts = compound.parts.filter((item) => item.role === "perimeter-wall");
  const gateParts = compound.parts.filter((item) => item.role === "gate" || item.role === "yimen");
  // 院墙顶高：屋面探到院墙上方算不算冲突，唯一判据是竖向净空，不是平面投影。
  const wallTop = wallParts.reduce((top, item) => Math.max(top, item.height), 0);

  const block = (shape: BlockShape): void => {
    const { width: bw, depth: bd, height: bodyTop, form, rotation, role } = shape;
    const root = base.clone().multiply(trs(shape.x, 0, shape.z, rotation, 1, 1, 1));
    const put = (batch: GeoBatch, lx: number, ly: number, lz: number, sx: number, sy: number, sz: number) =>
      batch.addBox(root.clone().multiply(trs(lx, ly, lz, 0, sx, sy, sz)));
    const blockFrame = childWindowGlowFrame(glowFrame, shape.x, shape.z, rotation);

    const rise = (bd / 2) * pitch;
    // 屋面探到院墙上方本身不冲突：院墙 2.35 m，厢房柱头 3.1 m，檐口在墙上空 0.75 m 处飞过，
    // 那是披檐，是形制。只有檐口条（板底）真会切进墙顶时才收檐，判据看竖向净空。
    const room = eaveRoomToWalls(wallParts, shape.x, shape.z, rotation, bw / 2, bd / 2);
    const clearsWallTop = bodyTop - ROOF_THICKNESS > wallTop + 0.02;
    const fittedEaves = clearsWallTop
      ? eaves
      : room.inner >= WALL_GAP + 0.02
        ? Math.min(eaves, room.inner - WALL_GAP)
        : Math.min(eaves, Math.max(0, room.outer - WALL_GAP));
    const spec: RoofSpec = { width: bw, depth: bd, rise, eaves: fittedEaves, form };
    // 柱头不是一个常数：hip 的山面比正脊侧低一大截，柱头与额枋只能落在前檐
    // 最低的那条板底上，墙顶才不会被屋面切掉。
    const headAt = (lz: number): number =>
      Math.min(bodyTop + roofUndersideAt(spec, 0, lz), bodyTop + roofUndersideAt(spec, bw / 2, lz));
    const eavePostTop = headAt(bd / 2 - 0.05) - LINTEL_HEIGHT;
    const eaveLevels = eaveLineLevels(bodyTop, ROOF_THICKNESS);

    const bayWidth = 2.6;
    const bays = Math.max(2, Math.round(bw / bayWidth));
    const doorPlan = doorOf(role, bw);
    const door = doorPlan.width;
    const clearance = planDoorFrameClearance(door, FRAME_WIDTH, SUPPORT_WIDTH, FRAME_GAP);
    // 承托柱由 planFacadeColumns 补在门框外侧；柱子与洞口互斥，柱身不会穿门洞。
    const columns = planFacadeColumns(bw, bays, door, COLUMN_WIDTH, SUPPORT_WIDTH, clearance.jambInset);
    const storeys = planStoreys(PLINTH_TOP, eavePostTop, shape.floors, TIMBER_SYSTEM.floorHeight);
    const groundBandTop = storeys[1] - 0.02;
    const upperLevels = Math.max(0, storeys.length - 2);
    const doorHeight = Math.max(2.0, Math.min(DOOR_MAX, groundBandTop - PLINTH_TOP - 0.32));
    const outerZ = bd / 2;
    const wallZ = outerZ - WALL_THICKNESS / 2;
    const facadeZ = outerZ + 0.02;

    // 结构检查器的输入全部是上面这些已经落地的数值：检查器只判关系，不再算第二套模型。
    const structureFrontOpenings: StructureOpening[] = [];
    const structureFrontWalls: StructureWallSegment[] = [];
    const structureBands: StructureBand[] = [];
    const structureFrontBeams: StructureBeam[] = [];
    const structureRearBeams: StructureBeam[] = [];
    const structureSideBeams: StructureBeam[] = [];
    const structureSideColumns: StructureColumn[] = [];

    // ① 主体结构：台基（压边只在真会探出院墙外皮时收回，贴墙的建筑仍是满压边）
    const apron = Math.min(0.35, Math.max(0.08, room.outer - WALL_GAP));
    put(batches.stone, 0, PLINTH_TOP / 2, 0, bw + 2 * apron, PLINTH_TOP, bd + 2 * apron);

    // ② 围护：山墙与后墙整片，正面按门洞分段
    for (const sx of [-1, 1]) {
      put(
        wall,
        sx * (bw / 2 - WALL_THICKNESS / 2),
        PLINTH_TOP + (bodyTop - PLINTH_TOP) / 2,
        0,
        WALL_THICKNESS,
        bodyTop - PLINTH_TOP,
        bd
      );
    }
    put(wall, 0, (PLINTH_TOP + groundBandTop) / 2, -wallZ, bw, groundBandTop - PLINTH_TOP, WALL_THICKNESS);
    const doorOpening: FacadeOpening = {
      start: -door / 2,
      end: door / 2,
      bottom: PLINTH_TOP,
      top: PLINTH_TOP + doorHeight,
    };
    const doorWalls = wallSegmentsAroundOpenings(bw, PLINTH_TOP, groundBandTop, [doorOpening]);
    if (import.meta.env.DEV) {
      structureFrontOpenings.push({
        kind: "door",
        start: doorOpening.start,
        end: doorOpening.end,
        bottom: doorOpening.bottom,
        top: doorOpening.top,
      });
      for (const seg of doorWalls) structureFrontWalls.push(seg);
    }
    for (const seg of doorWalls) {
      put(wall, seg.center, seg.bottom + seg.height / 2, wallZ, seg.length, seg.height, WALL_THICKNESS);
    }

    /** 窗洞装饰：室内暗底 + 两立框 + 上下框 + 三竖棂 + 两横棂，与街屋同一套棂条。 */
    const sash = (cx: number, bottom: number, top: number, width: number): void => {
      const mid = (bottom + top) / 2;
      const h = top - bottom;
      put(batches.interior, cx, mid, wallZ - 0.14, width - 0.08, h - 0.06, 0.06);
      for (const sx of [-1, 1]) put(timber, cx + (sx * (width + 0.1)) / 2, mid, outerZ - 0.02, 0.1, h + 0.1, 0.14);
      put(timber, cx, top + 0.05, outerZ - 0.02, width + 0.2, 0.1, 0.14);
      put(timber, cx, bottom - 0.05, outerZ - 0.02, width + 0.2, 0.1, 0.14);
      for (const sx of [-1, 0, 1]) put(timber, cx + (sx * width) / 3.4, mid, outerZ, 0.055, h, 0.06);
      for (const sy of [-1, 1]) put(timber, cx, mid + (sy * h) / 6, outerZ, width, 0.055, 0.06);
    };

    // 二层以上：楼板边梁 → 上层柱 → 真窗洞（D-05）
    for (let level = 1; level <= upperLevels; level += 1) {
      const bandBottom = storeys[level];
      const bandTop = (level + 1 < storeys.length ? storeys[level + 1] : eavePostTop) - 0.02;
      put(timber, 0, bandBottom - FLOOR_BEAM / 2, outerZ - 0.05, bw + 0.2, FLOOR_BEAM, 0.24);
      put(timber, 0, bandBottom - FLOOR_BEAM / 2, -(outerZ - 0.05), bw + 0.2, FLOOR_BEAM, 0.24);
      for (const sx of [-1, 1]) put(timber, sx * (bw / 2 - 0.05), bandBottom - FLOOR_BEAM / 2, 0, 0.24, FLOOR_BEAM, bd);
      if (import.meta.env.DEV) {
        structureFrontBeams.push({
          y: bandBottom - FLOOR_BEAM / 2,
          height: FLOOR_BEAM,
          start: -(bw + 0.2) / 2,
          end: (bw + 0.2) / 2,
        });
        structureRearBeams.push({
          y: bandBottom - FLOOR_BEAM / 2,
          height: FLOOR_BEAM,
          start: -(bw + 0.2) / 2,
          end: (bw + 0.2) / 2,
        });
        structureSideBeams.push({
          y: bandBottom - FLOOR_BEAM / 2,
          height: FLOOR_BEAM,
          start: -bd / 2,
          end: bd / 2,
        });
      }
      // 顶层 band 的上界就是 eavePostTop（额枋坐在柱头上），只有中间层才让出楼板梁的高度。
      const postTop = level + 1 < storeys.length - 1 ? storeys[level + 1] - FLOOR_BEAM : eavePostTop;
      for (const cx of columns) {
        put(timber, cx, (bandBottom + postTop) / 2, facadeZ, COLUMN_WIDTH, postTop - bandBottom, COLUMN_WIDTH);
      }
      const windows = planFacadeWindowsBetweenColumns(columns, (bw / bays) * 0.62);
      const sill = bandBottom + WINDOW_SILL;
      const head = Math.min(sill + WINDOW_MAX, bandTop - 0.18);
      const openings: FacadeOpening[] = windows.map((w) => ({
        start: w.center - w.width / 2,
        end: w.center + w.width / 2,
        bottom: sill,
        top: head,
      }));
      const bandWalls = wallSegmentsAroundOpenings(bw, bandBottom, bandTop, openings);
      if (import.meta.env.DEV) {
        const band: StructureBand = {
          bottom: bandBottom,
          top: bandTop,
          front: { columns: [], openings: [], walls: [] },
          rear: { columns: [], openings: [], walls: [] },
        };
        for (const cx of columns) {
          band.front.columns.push({
            x: cx,
            foot: bandBottom,
            head: postTop,
            width: COLUMN_WIDTH,
            normal: [-COLUMN_WIDTH / 2 + 0.02, COLUMN_WIDTH / 2 + 0.02],
          });
        }
        for (const hole of openings) {
          band.front.openings.push({
            kind: "window",
            start: hole.start,
            end: hole.end,
            bottom: hole.bottom,
            top: hole.top,
          });
        }
        for (const seg of bandWalls) band.front.walls.push(seg);
        band.rear.walls.push({ center: 0, length: bw, bottom: bandBottom, height: bandTop - bandBottom });
        structureBands.push(band);
      }
      for (const seg of bandWalls) {
        put(wall, seg.center, seg.bottom + seg.height / 2, wallZ, seg.length, seg.height, WALL_THICKNESS);
      }
      put(wall, 0, (bandBottom + bandTop) / 2, -wallZ, bw, bandTop - bandBottom, WALL_THICKNESS);
      if (head - sill >= 0.6) {
        for (const w of windows) {
          sash(w.center, sill, head, w.width);
          // 光面贴在窗后暗底的外皮上 2 mm：室内暗底在前，光面不抢棂条。
          addWindowGlow(glow, "storey", blockFrame, {
            x: w.center,
            y: (sill + head) / 2,
            z: wallZ - 0.108,
            width: w.width - 0.08,
            height: head - sill - 0.06,
            axis: "z",
            facing: 1,
          });
        }
      }
    }

    // ③ 主体结构：檐柱 + 柱础，柱头落额枋
    const groundPostTop = upperLevels > 0 ? storeys[1] - FLOOR_BEAM : eavePostTop;
    for (const cx of columns) {
      put(timber, cx, (PLINTH_TOP + groundPostTop) / 2, facadeZ, COLUMN_WIDTH, groundPostTop - PLINTH_TOP, COLUMN_WIDTH);
      put(batches.stone, cx, PLINTH_TOP + 0.11, facadeZ, 0.44, 0.22, 0.44);
    }
    put(timber, 0, eavePostTop + LINTEL_HEIGHT / 2, facadeZ, bw + 0.2, LINTEL_HEIGHT, COLUMN_WIDTH);
    const rearHead = headAt(-(bd / 2 - 0.05));
    put(timber, 0, rearHead - LINTEL_HEIGHT / 2, -facadeZ, bw + 0.2, LINTEL_HEIGHT, 0.26);
    for (const sx of [-1, 1]) {
      put(timber, sx * facadeZ, eavePostTop + LINTEL_HEIGHT / 2, 0, 0.26, LINTEL_HEIGHT, bd + 0.5);
      for (const pz of planGablePosts(bd, 2.4)) {
        if (Math.abs(Math.abs(pz) - bd / 2) < 0.25) continue;
        put(timber, sx * facadeZ, PLINTH_TOP + (bodyTop - PLINTH_TOP) / 2, pz, 0.18, bodyTop - PLINTH_TOP, 0.22);
        // 两面山墙是镜像的同一根柱：只登记一次，否则每条山墙缺陷会报两遍。
        if (import.meta.env.DEV && sx === 1) {
          structureSideColumns.push({
            x: pz,
            foot: PLINTH_TOP,
            head: bodyTop,
            width: 0.22,
            headroom: headAt(pz),
            normal: [-0.09, 0.09],
          });
        }
      }
    }

    if (import.meta.env.DEV) {
      structureFrontBeams.push({
        y: eavePostTop + LINTEL_HEIGHT / 2,
        height: LINTEL_HEIGHT,
        start: -(bw + 0.2) / 2,
        end: (bw + 0.2) / 2,
      });
      structureRearBeams.push({
        y: rearHead - LINTEL_HEIGHT / 2,
        height: LINTEL_HEIGHT,
        start: -(bw + 0.2) / 2,
        end: (bw + 0.2) / 2,
      });
      structureSideBeams.push({
        y: eavePostTop + LINTEL_HEIGHT / 2,
        height: LINTEL_HEIGHT,
        start: -(bd + 0.5) / 2,
        end: (bd + 0.5) / 2,
      });
    }

    // ④ 装饰：门框、门扇、门槛；门屋是穿堂，不加门扇也不挡视线
    for (const sx of [-1, 1]) {
      put(
        timber,
        (sx * (door + FRAME_WIDTH)) / 2,
        PLINTH_TOP + (doorHeight + FRAME_WIDTH) / 2,
        outerZ - 0.02,
        FRAME_WIDTH,
        doorHeight + FRAME_WIDTH,
        0.16
      );
    }
    put(timber, 0, PLINTH_TOP + doorHeight + 0.09, outerZ - 0.02, door + FRAME_WIDTH * 2, 0.18, 0.16);
    if (doorPlan.leaves === 2) {
      for (const sx of [-1, 1]) {
        put(timber, (sx * door) / 4, PLINTH_TOP + doorHeight / 2, wallZ - 0.02, door / 2 - 0.06, doorHeight - 0.08, 0.09);
      }
      put(batches.stone, 0, PLINTH_TOP + 0.05, outerZ - 0.1, door, 0.1, 0.26);
    } else if (doorPlan.leaves === 1) {
      put(timber, 0, PLINTH_TOP + doorHeight / 2, wallZ - 0.02, door - 0.06, doorHeight - 0.08, 0.09);
      put(batches.stone, 0, PLINTH_TOP + 0.05, outerZ - 0.1, door, 0.1, 0.26);
    }
    // 门后一进深的暗底：门开着才是"洞"，而不是贴在墙上的板。门屋是穿堂，留空让院子透出来。
    if (doorPlan.leaves > 0) {
      put(batches.interior, 0, PLINTH_TOP + doorHeight / 2, wallZ - 0.34, door - 0.06, doorHeight - 0.06, 0.06);
    }

    // ⑤ 屋顶：瓦面 + 檐口条 + 正脊（hip 也补，与街屋一致，D-17）+ 脊头翘尖
    const roofMatrix = root.clone().multiply(trs(0, bodyTop, 0, 0, 1, 1, 1));
    const roofGeometry = buildRoofGeometry(spec);
    batches.roof.add(roofGeometry, roofMatrix);
    roofGeometry.dispose();
    if (form === "gable" || form === "overhang") {
      const gableWall = buildGableWallGeometry(spec);
      wall.add(gableWall, root.clone().multiply(trs(0, bodyTop, 0, 0, 1, 1, 1)));
      gableWall.dispose();
    }
    const metrics = roofMetrics(spec);
    for (const sz of [-1, 1]) {
      put(batches.ridge, 0, eaveLevels.stripCentre, sz * metrics.halfDepth, metrics.halfWidth * 2, eaveLevels.stripHeight, 0.24);
    }
    put(batches.ridge, 0, bodyTop + rise + 0.06, 0, metrics.ridgeHalf * 2 + 0.2, 0.26, 0.36);
    for (const sx of [-1, 1]) {
      put(batches.ridge, sx * (metrics.ridgeHalf + 0.1), bodyTop + rise + 0.26, 0, 0.26, 0.52, 0.32);
      put(batches.ridge, sx * (metrics.ridgeHalf + 0.2), bodyTop + rise + 0.6, 0, 0.2, 0.26, 0.26);
    }

    // 屋架与博风板：与街屋同一份纯计划，椽檩进 rafter 两批（按距离可整批关掉）、
    // 博风板仍进 ridge。
    for (const member of planRoofRafters(spec)) {
      rafters.addBox(root.clone().multiply(roofMemberMatrix(member, bodyTop)));
    }
    for (const member of planRoofPurlins(spec)) {
      rafters.addBox(root.clone().multiply(roofMemberMatrix(member, bodyTop)));
    }
    for (const member of planRoofBargeBoards(spec)) {
      batches.ridge.addBox(root.clone().multiply(roofMemberMatrix(member, bodyTop)));
    }

    if (import.meta.env.DEV) {
      // 组团只生成 hip / gable 两种屋面；两种都必须有山墙填板之外的东西可查，这里照实登记。
      const strips: StructureEaveStrip[] =
        form === "lean-to"
          ? [{ face: "front", y: eaveLevels.stripCentre, height: eaveLevels.stripHeight }]
          : [
              { face: "front", y: eaveLevels.stripCentre, height: eaveLevels.stripHeight },
              { face: "rear", y: eaveLevels.stripCentre, height: eaveLevels.stripHeight },
            ];
      const structureRidge: StructureRidge | null =
        form === "lean-to"
          ? null
          : { y: bodyTop + rise + 0.06, height: 0.26, length: metrics.ridgeHalf * 2 + 0.2 };
      reportCompound({
        position: { x: building.position.x, z: building.position.z, rotationY: building.rotation },
        frame: { x: shape.x, z: shape.z, rotationY: rotation },
        input: {
          buildingId: building.id,
          part: role,
          width: bw,
          depth: bd,
          floors: shape.floors,
          plinthTop: PLINTH_TOP,
          bodyTop,
          eavePostTop,
          eave: {
            slabTop: eaveLevels.slabTop,
            slabBottom: eaveLevels.slabBottom,
            stripCentre: eaveLevels.stripCentre,
            stripHeight: eaveLevels.stripHeight,
            length: metrics.halfWidth * 2,
            halfDepth: metrics.halfDepth,
          },
          roof: {
            form,
            rise,
            frontUnderside: headAt(bd / 2 - 0.05),
            rearUnderside: rearHead,
            // A lean-to has no ridge: its high edge is the back eaves line.
            ridgeUnderside: bodyTop + roofUndersideAt(spec, 0, form === "lean-to" ? -bd / 2 : 0),
            roofTop: bodyTop + rise,
            strips,
            tileCapY: eaveLevels.stripCentre,
            gableInfill:
              form === "hip" ? null : { base: eaveLevels.slabTop, apex: bodyTop + Math.max(0, rise - ROOF_THICKNESS) },
          },
          ridge: structureRidge,
          front: {
            axis: "x",
            plane: bd / 2,
            length: bw,
            wallHead: headAt(bd / 2 - 0.05),
            wallNormal: [-WALL_THICKNESS, 0],
            endWalls: true,
            columns: columns.map((cx) => ({
              x: cx,
              foot: PLINTH_TOP,
              head: groundPostTop,
              width: COLUMN_WIDTH,
              plinth: { foot: PLINTH_TOP, top: PLINTH_TOP + 0.22 },
              normal: [-COLUMN_WIDTH / 2 + 0.02, COLUMN_WIDTH / 2 + 0.02],
            })),
            beams: structureFrontBeams,
            openings: structureFrontOpenings,
            walls: structureFrontWalls,
          },
          rear: {
            axis: "x",
            plane: -bd / 2,
            length: bw,
            wallHead: rearHead,
            wallNormal: [0, WALL_THICKNESS],
            endWalls: true,
            columns: [],
            beams: structureRearBeams,
            openings: [],
            walls: [{ center: 0, length: bw, bottom: PLINTH_TOP, height: groundBandTop - PLINTH_TOP }],
          },
          side: {
            axis: "z",
            plane: bw / 2,
            length: bd,
            wallHead: bodyTop,
            wallNormal: [-WALL_THICKNESS, 0],
            endWalls: true,
            columns: structureSideColumns,
            beams: structureSideBeams,
            openings: [],
            walls: [{ center: 0, length: bd, bottom: PLINTH_TOP, height: bodyTop - PLINTH_TOP }],
          },
          storeys,
          bands: structureBands,
        },
      });
    }
  };

  /** 塔：逐层收分，每层四面开真洞，塔檐板压在瓦口下不再与屋面共面。 */
  const pagodaTower = (p: CompoundPagoda): void => {
    const plinthHeight = p.baseHeight - 0.15;
    place(batches.stone, p.x, plinthHeight / 2, p.z, p.baseWidth, plinthHeight, p.baseWidth);
    place(batches.stone, p.x, p.baseHeight - 0.1, p.z, p.baseWidth - 0.7, 0.2, p.baseWidth - 0.7);
    let y = p.baseHeight;
    for (let level = 0; level < p.storeys; level += 1) {
      const bodyWidth = Math.max(1.6, p.bodyWidth - level * p.taper);
      const top = y + p.storeyHeight;
      const inner = bodyWidth / 2 - PAGODA_WALL / 2;
      const doorHeight = Math.min(PAGODA_DOOR.height, p.storeyHeight - 1.0);
      const door: FacadeOpening = {
        start: -PAGODA_DOOR.width / 2,
        end: PAGODA_DOOR.width / 2,
        bottom: y + 0.1,
        top: y + 0.1 + doorHeight,
      };
      const windowWidth = Math.min(PAGODA_WINDOW.width, bodyWidth - 1.1);
      const windowBottom = y + PAGODA_WINDOW.sill;
      const window: FacadeOpening = {
        start: -windowWidth / 2,
        end: windowWidth / 2,
        bottom: windowBottom,
        top: Math.min(windowBottom + PAGODA_WINDOW.height, top - 0.6),
      };
      /** 一面墙：按洞口分段，洞口是真洞，不是贴片。 */
      const panel = (sign: 1 | -1, hole: FacadeOpening, alongZ: boolean): void => {
        for (const seg of wallSegmentsAroundOpenings(bodyWidth, y, top, [hole])) {
          if (alongZ) {
            place(wall, p.x + seg.center, seg.bottom + seg.height / 2, p.z + sign * inner, seg.length, seg.height, PAGODA_WALL);
          } else {
            place(wall, p.x + sign * inner, seg.bottom + seg.height / 2, p.z + seg.center, PAGODA_WALL, seg.height, seg.length);
          }
        }
      };
      /** 洞口装饰：槛 + 两立框 + 楣，板门两扇 / 直棂窗，洞后一道室内暗底。 */
      const sash = (sign: 1 | -1, hole: FacadeOpening, alongZ: boolean, leaves: 0 | 2): void => {
        const width = hole.end - hole.start;
        const centre = (hole.start + hole.end) / 2;
        const mid = (hole.bottom + hole.top) / 2;
        const height = hole.top - hole.bottom;
        const bar = (u: number, sy: number, du: number, dy: number, thickness: number): void => {
          if (alongZ) place(timber, p.x + u, sy, p.z + sign * (bodyWidth / 2 + 0.02), du, dy, thickness);
          else place(timber, p.x + sign * (bodyWidth / 2 + 0.02), sy, p.z + u, thickness, dy, du);
        };
        bar(centre, hole.bottom - 0.05, width + 0.24, 0.1, 0.14);
        for (const sx of [-1, 1]) bar(centre + (sx * (width + 0.12)) / 2, mid, 0.12, height + 0.12, 0.12);
        bar(centre, hole.top + 0.06, width + 0.24, 0.12, 0.12);
        if (leaves === 2) {
          for (const sx of [-1, 1]) bar(centre + (sx * width) / 4, mid, width / 2 - 0.06, height - 0.06, 0.08);
        } else {
          for (const sx of [-1, 0, 1]) bar(centre + (sx * width) / 3.2, mid, 0.05, height - 0.04, 0.06);
          for (const sy of [-1, 1]) bar(centre, mid + (sy * height) / 6, width, 0.05, 0.06);
        }
        if (alongZ) {
          place(batches.interior, p.x + centre, mid, p.z + sign * (inner - 0.1), width - 0.04, height - 0.04, 0.05);
        } else {
          place(batches.interior, p.x + sign * (inner - 0.1), mid, p.z + centre, 0.05, height - 0.04, width - 0.04);
        }
        if (leaves === 0) {
          // 塔身三面直棂窗：光面落在窗后暗底的外皮上，塔檐与棂条挡出层次；
          // 正面那道板门是实心门扇，门后没有可读的室内，不点灯。
          addWindowGlow(glow, "storey", glowFrame, {
            x: alongZ ? p.x + centre : p.x + sign * (inner - 0.073),
            y: mid,
            z: alongZ ? p.z + sign * (inner - 0.073) : p.z + centre,
            width: width - 0.04,
            height: height - 0.04,
            axis: alongZ ? "z" : "x",
            facing: sign,
          });
        }
      };
      panel(1, door, true);
      sash(1, door, true, 2);
      for (const sign of [-1, 1] as const) {
        panel(sign, window, true);
        sash(sign, window, true, 0);
        panel(sign, window, false);
        sash(sign, window, false, 0);
      }
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          place(
            timber,
            p.x + sx * (bodyWidth / 2 + 0.03),
            y + p.storeyHeight / 2,
            p.z + sz * (bodyWidth / 2 + 0.03),
            0.2,
            p.storeyHeight,
            0.2
          );
        }
      }
      const eaveWidth = bodyWidth + 2 * (p.eaveOverhang + EAVE_SLAB);
      const eaveSpec: RoofSpec = { width: eaveWidth, depth: eaveWidth, rise: p.eaveRise, eaves: EAVE_SLAB, form: "hip" };
      const eaveMatrix = base.clone().multiply(trs(p.x, top, p.z, 0, 1, 1, 1));
      const eaveGeometry = buildRoofGeometry(eaveSpec);
      batches.roof.add(eaveGeometry, eaveMatrix);
      eaveGeometry.dispose();
      const eaveMetrics = roofMetrics(eaveSpec);
      const levels = eaveLineLevels(top, ROOF_THICKNESS);
      for (const sign of [-1, 1]) {
        place(batches.ridge, p.x, levels.stripCentre, p.z + sign * eaveMetrics.halfDepth, eaveMetrics.halfWidth * 2, levels.stripHeight, 0.2);
        place(batches.ridge, p.x + sign * eaveMetrics.halfWidth, levels.stripCentre, p.z, 0.2, levels.stripHeight, eaveMetrics.halfDepth * 2);
      }
      place(batches.ridge, p.x, top + p.eaveRise + 0.04, p.z, eaveMetrics.ridgeHalf * 2 + 0.1, 0.14, 0.22);
      y = top + p.storeyGap;
    }
    roof(p.x, y, p.z, p.capWidth, p.capWidth, p.capRise, "hip");
    // 塔刹立在攒尖顶之上，总高仍由数据决定（PAGODA_CONFIG 的 29.1 m）。
    const spire = y + p.capRise;
    place(batches.ridge, p.x, spire + p.finialHeight / 2, p.z, 0.22, p.finialHeight, 0.22);
    for (let ring = 0; ring < FINIAL_RINGS.length; ring += 1) {
      const size = 0.9 - ring * 0.2;
      place(batches.ridge, p.x, spire + p.finialHeight * FINIAL_RINGS[ring], p.z, size, 0.12, size);
    }
  };

  const placePart = (part: CompoundPart): void => {
    // 厢房是同一座厅堂转 90°：局部 +z 朝院内，门开在院子这一侧。
    if (part.role === "wing" || (part.doorSide === "x" && HALL_ROLES.has(part.role))) {
      block({
        x: part.x,
        z: part.z,
        width: part.depth,
        depth: part.width,
        height: part.height,
        floors: 1,
        form: part.form,
        rotation: part.x >= 0 ? -Math.PI / 2 : Math.PI / 2,
        role: part.role,
      });
      return;
    }
    switch (part.role) {
      case "perimeter-wall": {
        // 院墙要穿过门屋时不是"糊一段墙"，是让口：门屋墙垛与院墙端面原本共面，
        // 共面会出 z-fighting 条纹，所以按门屋净宽各让 WALL_GAP 再分段画。
        const alongX = part.width > part.depth;
        const gaps: Array<[number, number]> = [];
        for (const gate of gateParts) {
          const reaches = alongX
            ? Math.abs(gate.z - part.z) < (gate.depth + part.depth) / 2 + 1e-6
            : Math.abs(gate.x - part.x) < (gate.width + part.width) / 2 + 1e-6;
          if (!reaches) continue;
          const centre = alongX ? gate.x : gate.z;
          const half = (alongX ? gate.width : gate.depth) / 2 + WALL_GAP;
          gaps.push([centre - half, centre + half]);
        }
        const centreSpan = alongX ? part.x : part.z;
        const span = alongX ? part.width : part.depth;
        for (const [lo, hi] of subtractSpans(
          centreSpan - span / 2,
          centreSpan + span / 2,
          gaps
        )) {
          const mid = (lo + hi) / 2;
          const length = hi - lo;
          if (length <= 0.05) continue;
          if (alongX) {
            place(wall, mid, part.height / 2, part.z, length, part.height, part.depth);
            place(batches.ridge, mid, part.height + 0.1, part.z, length + 0.2, 0.22, 0.42);
          } else {
            place(wall, part.x, part.height / 2, mid, part.width, part.height, length);
            place(batches.ridge, part.x, part.height + 0.1, mid, 0.42, 0.22, length + 0.2);
          }
        }
        return;
      }
      case "court":
      case "stable-yard":
        place(batches.stone, part.x, part.height / 2, part.z, part.width, part.height, part.depth);
        return;
      case "garden-plot":
        place(batches.stone, part.x, 0.06, part.z, part.width, 0.12, part.depth);
        place(batches.brick, part.x, part.height / 2, part.z, part.width, part.height, part.depth);
        return;
      case "screen-wall":
        place(batches.stone, part.x, 0.25, part.z, part.width, 0.5, part.depth);
        place(wall, part.x, 1.6, part.z, part.width - 0.4, 2.4, 0.3);
        place(batches.ridge, part.x, part.height, part.z, part.width + 0.2, 0.24, part.depth - 0.2);
        return;
      case "gate":
      case "main-hall":
      case "side-hall":
      case "servant-room":
      case "kitchen":
      case "storehouse":
      case "stable":
      case "study":
      case "library":
      case "lecture-hall":
      case "classroom":
      case "office":
      case "waiting-hall":
      case "yimen":
      case "sutra-hall":
      case "monk-cell":
      case "dormitory":
        block({
          x: part.x,
          z: part.z,
          width: part.width,
          depth: part.depth,
          height: part.height,
          floors: part.floors,
          form: part.form,
          rotation: (part.facing ?? 1) === 1 ? 0 : Math.PI,
          role: part.role,
        });
        return;
      default:
        return;
    }
  };

  for (const part of compound.parts) placePart(part);
  if (compound.pagoda) pagodaTower(compound.pagoda);
}
