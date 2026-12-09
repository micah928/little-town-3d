import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Building } from "../../world/types";
import { NORTHERN_SONG_MATERIALS } from "../../data/styles/northern-song/material-config";
import { ARCHETYPE_RULES, TIMBER_SYSTEM } from "../../data/styles/northern-song/architecture-config";
import { GeoBatch } from "../shared/geo-batch";
import {
  buildGableWallGeometry,
  buildLeanToSideWallGeometry,
  buildRoofGeometry,
  planRoofBargeBoards,
  planRoofPurlins,
  nearestBuildingGap,
  planRoofRafters,
  ROOF_THICKNESS,
  ROOF_TIMBER_LOD,
  roofMemberMatrix,
  roofTimberVisible,
  roofMetrics,
  roofUndersideAt,
  type RoofForm,
  type RoofSpec,
} from "./roof-geometry";
import {
  eaveLineLevels,
  planDoorFrameClearance,
  planFacadeColumns,
  planFacadeWindowCenters,
  planFacadeWindowsBetweenColumns,
  planGablePosts,
  planStoreys,
  wallSegmentsAroundOpenings,
} from "./facade-structure";
import {
  planEntranceSteps,
  solidDoorWidth as solidDoorOf,
  storefrontOpeningWidth,
} from "../../world/historical-buildings/entrance-steps";
import { buildCompound, isCompoundArchetype } from "./compound-layout";
import { solarState } from "../environment/sky/solar";
import { SNOW_SHEEN, snowSheenIntensity } from "../environment/snow-light";
import { dayOfYear } from "../environment/sky/sky-direction";
import { useSimulationStore } from "../store/useSimulationStore";
import {
  addWindowGlow,
  buildWindowGlowGeometry,
  createWindowGlowFrame,
  createWindowGlowLattice,
  createWindowGlowSink,
  type WindowGlowQuad,
} from "./window-glow";
import { BLOOM_LAYER } from "../postprocessing/bloom-layer";
import { MODULE_ADDITIVE_GAIN, WINDOW_GLOW_GAIN } from "../postprocessing/post-settings";
import { reportStreet } from "./structure-report";
import type {
  StructureBand,
  StructureBeam,
  StructureColumn,
  StructureEaveStrip,
  StructureOpening,
  StructureWallSegment,
} from "./structure-check";
import { tileTexture } from "./tile-texture";
import { useTownStore } from "../store/useTownStore";
import { DoorController, type DoorSource } from "./door-controller";

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const UNIT = new THREE.Vector3(1, 1, 1);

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

/** Concatenate non-indexed parts into one geometry so an eave row stays one draw call. */
function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = parts.map((part) => (part.index ? part.toNonIndexed() : part));
  let total = 0;
  for (const part of flat) total += part.attributes.position.count;
  const position = new Float32Array(total * 3);
  const normal = new Float32Array(total * 3);
  let offset = 0;
  for (const part of flat) {
    position.set(part.attributes.position.array as Float32Array, offset * 3);
    normal.set(part.attributes.normal.array as Float32Array, offset * 3);
    offset += part.attributes.position.count;
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.BufferAttribute(position, 3));
  merged.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  return merged;
}

/**
 * Eave edge: round tile caps (瓦当) every third of a metre with a drip tile
 * (滴水) hanging under each joint. Built in building space and merged, because
 * a row of 30 caps must not become 30 draw calls.
 */
function eaveTiles(width: number, y: number, z: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const count = Math.max(5, Math.round(width / 0.42));
  for (let i = 0; i < count; i++) {
    const x = -width / 2 + (width / count) * (i + 0.5);
    const cap = new THREE.CylinderGeometry(0.075, 0.075, 0.12, 6, 1, false);
    cap.rotateX(Math.PI / 2);
    cap.translate(x, y, z);
    parts.push(cap);
    const drip = new THREE.BoxGeometry(0.12, 0.19, 0.035);
    drip.translate(x, y - 0.16, z);
    parts.push(drip);
  }
  const merged = mergeParts(parts);
  for (const part of parts) part.dispose();
  return merged;
}

/** A solid street door that can swing: the leaf is one instanced box per building. */
interface DoorLeafSpec {
  buildingId: string;
  dark: boolean;
  /** World-space hinge at the left edge of the leaf. */
  hinge: [number, number, number];
  /** Building yaw; the leaf starts closed at this angle. */
  rotation: number;
  width: number;
  height: number;
  /** World-space centre of the closed leaf, used for the audio event. */
  eventPosition: [number, number, number];
  /** Building depth, so a click can be tested against the front facade. */
  depth: number;
}

interface Batches {
  stone: GeoBatch;
  plaster: GeoBatch;
  brick: GeoBatch;
  timberDark: GeoBatch;
  timberWarm: GeoBatch;
  /** 椽与檩单独两批：唯一目的是按相机距离整批开关，见 ROOF_TIMBER_LOD。 */
  rafterDark: GeoBatch;
  rafterWarm: GeoBatch;
  roof: GeoBatch;
  ridge: GeoBatch;
  interior: GeoBatch;
  /** 夜间窗光的光面清单，最后合成一张几何；白天只把材质 opacity 归零。 */
  glow: WindowGlowQuad[];
  glowGeometry: THREE.BufferGeometry | null;
  /** Street doors with a solid leaf; compounds keep their own static gates. */
  doorLeaves: DoorLeafSpec[];
  geometries: Record<string, THREE.BufferGeometry | null>;
}

/** 按距离整批开关的两批，材质仍是 timberDark / timberWarm 那两份实例。 */
const ROOF_TIMBER_BATCHES = ["rafterDark", "rafterWarm"] as const;

/** Write one door leaf. The unit box is translated +0.5 so the hinge is the origin. */
function writeDoorMatrix(
  mesh: THREE.InstancedMesh,
  spec: DoorLeafSpec,
  index: number,
  angle: number,
  dummy: THREE.Object3D
): void {
  dummy.position.set(spec.hinge[0], spec.hinge[1], spec.hinge[2]);
  dummy.rotation.set(0, spec.rotation + angle, 0);
  dummy.scale.set(spec.width, spec.height, 0.09);
  dummy.updateMatrix();
  mesh.setMatrixAt(index, dummy.matrix);
  mesh.instanceMatrix.needsUpdate = true;
}

/**
 * 北宋木构建筑的共享柱网：台基、墙体、檐柱、额枋、楼板勾栏与参数化屋顶，
 * 全部由 Building.historical 的数值推导，没有任何手工摆放。
 */
function buildBatches(buildings: Building[], seed: string): Batches {
  const batches: Batches = {
    stone: new GeoBatch(),
    plaster: new GeoBatch(),
    brick: new GeoBatch(),
    timberDark: new GeoBatch(),
    timberWarm: new GeoBatch(),
    rafterDark: new GeoBatch(),
    rafterWarm: new GeoBatch(),
    roof: new GeoBatch(),
    ridge: new GeoBatch(),
    interior: new GeoBatch(),
    glow: [],
    glowGeometry: null,
    doorLeaves: [],
    geometries: {},
  };
  // 组团也要把椽檩放进独立两批，否则那几座大宅的椽檩会跟着 timber 一直画到远景。
  const roofTimber = { dark: batches.rafterDark, warm: batches.rafterWarm };

  for (const building of buildings) {
    const data = building.historical;
    if (!data) continue;
    const rule = ARCHETYPE_RULES[data.archetype];
    const base = new THREE.Matrix4().compose(
      new THREE.Vector3(building.position.x, 0, building.position.z),
      new THREE.Quaternion().setFromAxisAngle(Y_AXIS, building.rotation),
      UNIT
    );
    const place = (batch: GeoBatch, x: number, y: number, z: number, sx: number, sy: number, sz: number) =>
      batch.addBox(base.clone().multiply(trs(x, y, z, 0, sx, sy, sz)));

    if (isCompoundArchetype(data.archetype)) {
      buildCompound(building, batches, roofTimber, { seed, quads: batches.glow });
      continue;
    }

    // 窗光只读这一栋自己的坐标系与 id：同 seed 同一栋楼永远得到同一组窗光，
    // 与遍历顺序无关。
    const glowFrame = createWindowGlowFrame(building.position.x, building.position.z, building.rotation);
    const glow = createWindowGlowSink(seed, building.id, data.archetype, batches.glow);

    const w = building.width;
    const d = building.depth;
    const eave = building.height;
    const wall = data.facade.wallMaterial === NORTHERN_SONG_MATERIALS.wallBrick ? batches.brick : batches.plaster;
    const timber = data.structure.timberColor === NORTHERN_SONG_MATERIALS.timberDark ? batches.timberDark : batches.timberWarm;

    // 台基
    place(batches.stone, 0, 0.16, 0, w + 0.7, 0.32, d + 0.7);

    const bodyTop = eave;
    const form: RoofForm = data.roof.form;
    const eaves = data.roof.eavesDepth * (form === "overhang" ? 1.15 : 1);
    const spec: RoofSpec = { width: w, depth: d, rise: (d / 2) * data.roof.pitch, eaves, form };
    // The slab starts at bodyTop and rises inward, so wall heads and post heads
    // sit on the underside instead of on a flat plane the roof cannot meet.
    const undersideAt = (x: number, z: number) => bodyTop + roofUndersideAt(spec, x, z);
    /** Lowest underside across the frontage, so a wall never pokes through the slope. */
    const headAt = (z: number) => Math.min(undersideAt(0, z), undersideAt(w / 2, z));
    // A lean-to closes its own rear with the wall band below, so its rear wall
    // stops at bodyTop instead of duplicating that band.
    const rearHead = form === "lean-to" ? bodyTop : headAt(-d / 2);
    const lintelHeight = 0.34;
    const eavePostTop = headAt(d / 2 - 0.05) - lintelHeight;
    const eaveLevels = eaveLineLevels(bodyTop, ROOF_THICKNESS);
    // 楼层：街屋可能是 1…4 层，每层都要有墙、梁架与真窗洞，所以先把楼层
    // 标高算出来，底层墙体一律收到首层楼面，上层另起。
    const storeys = planStoreys(0.32, eavePostTop, building.floors, TIMBER_SYSTEM.floorHeight);
    const groundBandTop = storeys[1] - 0.02;
    const doorFrameWidth = 0.14;
    const doorHeight = Math.min(bodyTop - 0.5, 2.9);
    const opening = storefrontOpeningWidth(w);
    const open = data.facade.storefrontEnabled && rule.storefront;
    const solidDoorWidth = solidDoorOf(w);
    const frontOpeningWidth = open ? opening : solidDoorWidth;
    const doorClearance = planDoorFrameClearance(solidDoorWidth, doorFrameWidth, 0.44);
    const spacing = Math.max(2.2, data.structure.columnSpacing);
    const bays = Math.max(2, Math.round(w / spacing));
    const windowY = Math.min(bodyTop - 0.9, 1.6);
    const sideWindowDepth = Math.min(1.25, d * 0.15);
    // Side posts follow the bay grid and the windows take the clear bay
    // centres, so a post can no longer land inside a window.
    const gablePosts = planGablePosts(d, spacing);
    const sideWindowCenters = planFacadeWindowCenters(d, gablePosts.length - 1, gablePosts, sideWindowDepth);
    const sideWindowOpenings = sideWindowCenters.map((z) => ({
      start: z - sideWindowDepth / 2,
      end: z + sideWindowDepth / 2,
      bottom: windowY - 0.5,
      top: windowY + 0.5,
    }));
    const rearPane = Math.min(1.5, w * 0.3);
    const rearWindowOpening = {
      start: -rearPane / 2,
      end: rearPane / 2,
      bottom: windowY - 0.5,
      top: windowY + 0.5,
    };
    const sideWallSegments = wallSegmentsAroundOpenings(d, 0.32, bodyTop, sideWindowOpenings);
    const rearWallSegments = wallSegmentsAroundOpenings(w, 0.32, Math.min(rearHead, groundBandTop), [rearWindowOpening]);
    const frontColumns = planFacadeColumns(w, bays, frontOpeningWidth, 0.3, 0.44, open ? 0 : doorClearance.jambInset);
    const rearColumns = [-w / 2, -rearPane / 2 - 0.12, rearPane / 2 + 0.12, w / 2];
    const bayWidth = w / bays;
    // Dev-only capture of the numbers this branch has already placed, so the
    // structure checker reads the placed arrays instead of re-deriving them.
    const structureFrontWalls: StructureWallSegment[] = [];
    const structureFrontOpenings: StructureOpening[] = [];
    const structureBands: StructureBand[] = [];

    // Side windows are real openings in the wall. Vertical frame posts stay
    // on corners and the centre bay instead of running through the windows.
    for (const sx of [-1, 1]) {
      for (const segment of sideWallSegments) {
        place(
          wall,
          sx * (w / 2 - 0.16),
          segment.bottom + segment.height / 2,
          segment.center,
          0.32,
          segment.height,
          segment.length,
        );
      }
    }
    // The rear eave wall stays closed; its lattice window is kept clear of
    // the supporting posts below.
    for (const segment of rearWallSegments) {
      place(
        wall,
        segment.center,
        segment.bottom + segment.height / 2,
        -d / 2 + 0.16,
        segment.length,
        segment.height,
        0.32,
      );
    }

    if (open) {
      // 敞口店面：柱网先行。檐柱落在洞口边缘（planFacadeColumns 的承托柱），
      // 砖垛只填柱间净空，所以柱身整根露在垛外，不再是贴在墙面上的木片。
      if (import.meta.env.DEV) {
        structureFrontOpenings.push({ kind: "storefront", start: -opening / 2, end: opening / 2, bottom: 0.32, top: groundBandTop });
      }
      const jambOuter = opening / 2 + 0.22 + 0.15;
      const pierWidth = w / 2 - jambOuter;
      if (pierWidth > 0.2) {
        for (const sx of [-1, 1]) {
          place(wall, sx * (jambOuter + pierWidth / 2), 0.32 + (groundBandTop - 0.32) / 2, d / 2 - 0.16, pierWidth, groundBandTop - 0.32, 0.32);
          if (import.meta.env.DEV) {
            structureFrontWalls.push({
              center: sx * (jambOuter + pierWidth / 2),
              length: pierWidth,
              bottom: 0.32,
              height: groundBandTop - 0.32,
            });
          }
        }
      }
      // 走马板用木色收头：洞口以上整片留给木面，抹灰面不外露，开口上方
      // 不再出现一块读作空洞的黑带。
      place(timber, 0, doorHeight + (groundBandTop - doorHeight) / 2, d / 2 - 0.14, opening, groundBandTop - doorHeight, 0.24);
      // 柜台之后是一间退进去的暗铺面，比檐柱深得多，近景不会与柱头抢面。
      place(batches.interior, 0, 0.32 + doorHeight / 2, d / 2 - 1.7, opening - 0.4, doorHeight, 0.12);
      // 暗铺面外 6 mm 是一枚暖光面：柜台与货架挡出轮廓，里屋才有纵深。
      addWindowGlow(glow, "storefront", glowFrame, {
        x: 0,
        y: 0.32 + doorHeight / 2,
        z: d / 2 - 1.634,
        width: opening - 0.52,
        height: doorHeight - 0.12,
        axis: "z",
        facing: 1,
      });
      // 柜台分两段，中间让开中柱；柜台面比柱退后一档，柱仍在最前。柜身
      // 落到台基，否则柜台下面露出一条读作空虚的黑缝。
      for (const sx of [-1, 1]) {
        place(timber, sx * (opening / 4 + 0.07), 1.04, d / 2 - 0.62, opening / 2 - 0.08, 1.44, 0.4);
        place(timber, sx * (opening / 4 + 0.07), 1.79, d / 2 - 0.62, opening / 2 - 0.04, 0.1, 0.5);
      }
      // 柜台之后的货架：有货物支撑，开口才是一间铺面而不是一块黑洞。三
      // 道隔板与四根立柱，全部落在 timber 批次，不增加 draw call。
      for (const shelfY of [1.95, 2.25, 2.55]) {
        place(timber, 0, shelfY, d / 2 - 1.35, opening - 0.5, 0.14, 0.4);
      }
      for (const sx of [-1, 1]) {
        for (const upright of [opening / 2 - 0.3, opening / 6]) {
          place(timber, sx * upright, 2.25, d / 2 - 1.35, 0.12, 1.45, 0.12);
        }
      }
      // 门槛石与两级踏跺：铺面地面高于街面，进深用石阶收头。
      place(timber, 0, 0.38, d / 2 - 0.08, opening, 0.12, 0.26);
    } else {
      const structureDoor: StructureOpening = { kind: "door", start: -solidDoorWidth / 2, end: solidDoorWidth / 2, bottom: 0.32, top: 2.42 };
      const doorOpening = wallSegmentsAroundOpenings(w, 0.32, groundBandTop, [structureDoor]);
      if (import.meta.env.DEV) {
        structureFrontOpenings.push(structureDoor);
        for (const segment of doorOpening) structureFrontWalls.push(segment);
      }
      for (const segment of doorOpening) {
        place(
          wall,
          segment.center,
          segment.bottom + segment.height / 2,
          d / 2 - 0.16,
          segment.length,
          segment.height,
          0.32,
        );
      }
      // The backing panel sits deep inside: at 0.05 it shared the door's side
      // planes and every close view showed z-fighting stripes down the frame.
      place(batches.interior, 0, 1.4, d / 2 - 0.35, Math.min(1.6, w * 0.3), 2.1, 0.1);
      // 板门背后的灯：门缝里透出的一线光，近景才读得出来。
      addWindowGlow(glow, "door", glowFrame, {
        x: 0,
        y: 1.4,
        z: d / 2 - 0.294,
        width: Math.min(1.6, w * 0.3) - 0.1,
        height: 2.0,
        axis: "z",
        facing: 1,
      });
      // 实墙正面也要一扇能读出来的门：门扇、槛框与门前一步石阶。
      // 门扇不再并进 timber 批：它要能绕左门轴转开，所以单独进实例化门扇批。
      const panel = solidDoorWidth;
      const leafWidth = panel - 0.02;
      const leafZ = d / 2 - 0.02;
      const hingeLocalX = -leafWidth / 2;
      const cos = Math.cos(building.rotation);
      const sin = Math.sin(building.rotation);
      const hingeWorldX = building.position.x + hingeLocalX * cos + leafZ * sin;
      const hingeWorldZ = building.position.z - hingeLocalX * sin + leafZ * cos;
      const eventX = building.position.x + leafZ * sin;
      const eventZ = building.position.z + leafZ * cos;
      batches.doorLeaves.push({
        buildingId: building.id,
        dark: data.structure.timberColor === NORTHERN_SONG_MATERIALS.timberDark,
        hinge: [hingeWorldX, 0.32 + 1.05, hingeWorldZ],
        rotation: building.rotation,
        width: leafWidth,
        height: 2.1,
        eventPosition: [eventX, 1.4, eventZ],
        depth: d,
      });
      for (const sx of [-1, 1]) {
        place(timber, sx * (panel / 2 + 0.09), 0.32 + 1.12, d / 2 - 0.01, 0.14, 2.24, 0.14);
      }
      place(timber, 0, 0.32 + 2.28, d / 2 - 0.01, panel + 0.42, 0.18, 0.14);
    }
    // 门前石阶由 planEntranceSteps 统一出，渲染器不再内联写死；
    // 空间审计的 stair-placement 用的是同一份计划。
    for (const step of planEntranceSteps({ width: w, depth: d, open })) {
      place(batches.stone, step.x, step.height / 2, step.z, step.width, step.height, step.depth);
    }

    // 山墙木构与窗洞：角柱和中柱形成柱网，避开两侧窗洞。
    for (const sx of [-1, 1] as const) {
      for (const z of gablePosts) {
        const top = headAt(z) - 0.02;
        place(timber, sx * (w / 2 + 0.04), 0.32 + (top - 0.32) / 2, z, 0.16, top - 0.32, 0.24);
      }
      for (const z of sideWindowCenters) {
        const paneDepth = sideWindowDepth;
        place(batches.interior, sx * (w / 2 + 0.01), windowY, z, 0.1, 1.0, paneDepth);
        addWindowGlow(glow, "side", glowFrame, {
          x: sx * (w / 2 + 0.062),
          y: windowY,
          z,
          width: paneDepth - 0.06,
          height: 0.96,
          axis: "x",
          facing: sx,
        });
        // Lattice: three uprights and two rails turn a dark rectangle into a
        // window with a frame and bars, which is what the review asked for.
        for (const shift of [-0.32, 0, 0.32]) {
          place(timber, sx * (w / 2 + 0.06), windowY, z + paneDepth * shift, 0.07, 1.02, 0.055);
        }
        for (const railY of [-0.34, 0.34]) {
          place(timber, sx * (w / 2 + 0.07), windowY + railY, z, 0.06, 0.055, paneDepth);
        }
      }
      place(timber, sx * (w / 2 + 0.05), Math.min(bodyTop - 0.3, 2.75), 0, 0.14, 0.2, d + 0.06);
    }

    // 后檐墙：街区的背面同样挂牌、开窗，否则临街处会出现一面整面素板。
    const rearPostTop = rearHead - 0.2;
    for (const x of rearColumns) {
      place(timber, x, 0.32 + (rearPostTop - 0.32) / 2, -d / 2 - 0.04, 0.22, rearPostTop - 0.32, 0.18);
    }
    place(batches.interior, 0, windowY, -d / 2 - 0.02, rearPane, 1.0, 0.1);
    addWindowGlow(glow, "rear", glowFrame, {
      x: 0,
      y: windowY,
      z: -d / 2 - 0.072,
      width: rearPane - 0.06,
      height: 0.96,
      axis: "z",
      facing: -1,
    });
    for (const shift of [-0.32, 0, 0.32]) {
      place(timber, rearPane * shift, windowY, -d / 2 - 0.07, 0.055, 1.02, 0.07);
    }
    for (const railY of [-0.34, 0.34]) {
      place(timber, 0, windowY + railY, -d / 2 - 0.08, rearPane, 0.055, 0.06);
    }
    place(timber, 0, rearPostTop + 0.1, -d / 2 - 0.05, w + 0.06, 0.2, 0.16);

    // 檐柱沿开间布置；门洞区让开，并在两侧墙垛补承托柱。
    for (const x of frontColumns) {
      place(timber, x, 0.32 + (eavePostTop - 0.32) / 2, d / 2 - 0.05, 0.3, eavePostTop - 0.32, 0.3);
      // Stone plinth under every eave column: the foot of a timber post needs
      // something to stand on, and a bare post on the platform looks unfinished.
      place(batches.stone, x, 0.43, d / 2 - 0.05, 0.44, 0.22, 0.44);
    }
    // 敞口店面的洞口跨度过宽，额枋需要一根中柱接住一半净跨；柱身带石础，
    // 与两侧檐柱同一柱网高度，柜台在它身后分两段。
    if (open && opening > 4.4) {
      place(timber, 0, 0.32 + (eavePostTop - 0.32) / 2, d / 2 - 0.05, 0.28, eavePostTop - 0.32, 0.28);
      place(batches.stone, 0, 0.43, d / 2 - 0.05, 0.42, 0.22, 0.42);
    }
    // 额枋 sits on the post heads and its top touches the slab underside, so the
    // post / beam / roof stack closes without a gap or an overlap.
    place(timber, 0, eavePostTop + lintelHeight / 2, d / 2 - 0.05, w + 0.2, lintelHeight, 0.3);

    // 楼层：每层一段墙、一道楼层梁架、一组真窗洞。原来这里是贴在墙外的
    // 深色薄板，近景一看就是贴片，上下层之间也没有传力的梁。
    const storeyWindowWidth = bayWidth * 0.62;
    // 上层窗按柱间净空排布，柱身永远落在窗洞之外；等分点位会把窗压在
    // 下面那层的承托柱上，形成柱穿窗。
    // 敞口店面的通高中柱立在 x=0，上层窗洞必须绕开它，否则柱身穿窗。
    const storeyFrontColumns =
      open && opening > 4.4 ? [...frontColumns, 0].sort((a, b) => a - b) : frontColumns;
    const storeyWindows = planFacadeWindowsBetweenColumns(storeyFrontColumns, storeyWindowWidth);
    const storeyRearWindows = planFacadeWindowsBetweenColumns(rearColumns, storeyWindowWidth);
    const placeStoreyWindow = (x: number, bottom: number, width: number, face: 1 | -1) => {
      const zFace = (face * d) / 2;
      place(batches.interior, x, bottom + 0.52, zFace - face * 0.3, width, 1.04, 0.06);
      // 楼上的灯是临街那一面最容易被看见的光：正面记楼层窗，背面记后窗。
      addWindowGlow(glow, face === 1 ? "storey" : "rear", glowFrame, {
        x,
        y: bottom + 0.52,
        z: zFace - face * 0.268,
        width: width - 0.06,
        height: 1,
        axis: "z",
        facing: face,
      });
      for (const sx of [-1, 1]) {
        place(timber, x + sx * (width / 2 - 0.05), bottom + 0.52, zFace - face * 0.04, 0.1, 1.14, 0.14);
      }
      place(timber, x, bottom - 0.02, zFace - face * 0.04, width, 0.1, 0.14);
      place(timber, x, bottom + 1.08, zFace - face * 0.04, width, 0.1, 0.14);
      for (const shift of [-0.3, 0, 0.3]) {
        place(timber, x + width * shift, bottom + 0.52, zFace - face * 0.07, 0.055, 1.02, 0.06);
      }
      for (const railY of [-0.27, 0.27]) {
        place(timber, x, bottom + 0.52 + railY, zFace - face * 0.08, width, 0.055, 0.05);
      }
    };
    for (let level = 1; level < storeys.length - 1; level++) {
      const bandBottom = storeys[level];
      const bandTop = storeys[level + 1] - 0.02;
      // 楼层梁架：前后檐各一道、两侧各一道，楼板与上层墙体都交到檐柱柱头。
      place(timber, 0, bandBottom - 0.14, d / 2 - 0.05, w + 0.2, 0.28, 0.24);
      place(timber, 0, bandBottom - 0.14, -d / 2 + 0.05, w + 0.2, 0.28, 0.24);
      for (const sx of [-1, 1]) {
        place(timber, sx * (w / 2 - 0.05), bandBottom - 0.14, 0, 0.24, 0.28, d);
      }
      if (import.meta.env.DEV) {
        structureBands.push({
          bottom: bandBottom,
          top: bandTop,
          front: { columns: [], openings: [], walls: [] },
          rear: { columns: [], openings: [], walls: [] },
        });
      }
      if (bandTop - bandBottom < 1.6) continue;
      const winBottom = bandBottom + 0.95;
      const winTop = Math.min(winBottom + 1.04, bandTop - 0.12);
      if (winTop - winBottom > 0.6) {
        const openings: StructureOpening[] = storeyWindows.map((window) => ({
          kind: "window" as const,
          start: window.center - window.width / 2,
          end: window.center + window.width / 2,
          bottom: winBottom,
          top: winTop,
        }));
        const frontSegments = wallSegmentsAroundOpenings(w, bandBottom, bandTop, openings);
        for (const segment of frontSegments) {
          place(wall, segment.center, segment.bottom + segment.height / 2, d / 2 - 0.16, segment.length, segment.height, 0.32);
        }
        if (import.meta.env.DEV) {
          const band = structureBands[structureBands.length - 1];
          band.front.openings = openings;
          band.front.walls = frontSegments;
        }
        const rearTop = Math.min(bandTop, rearHead);
        if (rearTop - bandBottom > 0.4) {
          const rearOpenings: StructureOpening[] = storeyRearWindows.map((window) => ({
            kind: "window" as const,
            start: window.center - window.width / 2,
            end: window.center + window.width / 2,
            bottom: winBottom,
            top: Math.min(winTop, rearTop),
          }));
          const rearSegments = wallSegmentsAroundOpenings(w, bandBottom, rearTop, rearOpenings);
          for (const segment of rearSegments) {
            place(wall, segment.center, segment.bottom + segment.height / 2, -d / 2 + 0.16, segment.length, segment.height, 0.32);
          }
          if (import.meta.env.DEV) {
            const band = structureBands[structureBands.length - 1];
            band.rear.openings = rearOpenings;
            band.rear.walls = rearSegments;
          }
        }
        for (const window of storeyWindows) {
          placeStoreyWindow(window.center, winBottom, window.width, 1);
        }
        for (const window of storeyRearWindows) {
          placeStoreyWindow(window.center, winBottom, window.width, -1);
        }
      }
    }

    // 挑台：临河酒楼茶楼的二层以上向河面挑出，底层做檐廊立柱。没有挑台的
    // 街屋仍用勾栏，两种读法对应两种业态，不是同一面墙换皮。
    const gallery = data.galleryDepth ?? 0;
    if (gallery > 0.4) {
      for (let level = 1; level < storeys.length - 1; level++) {
        const y = storeys[level];
        place(timber, 0, y + 0.02, d / 2 + gallery / 2, w + 0.4, 0.16, gallery);
        place(timber, 0, y + 0.92, d / 2 + gallery - 0.06, w + 0.4, 0.1, 0.12);
        // 望柱与挑梁都落在檐柱柱网上，不再按开间等分另起一套点位。
        for (const x of frontColumns) {
          place(timber, x, y + 0.5, d / 2 + gallery - 0.06, 0.1, 0.86, 0.1);
          place(timber, x, y - 0.18, d / 2 + gallery * 0.5, 0.16, 0.44, gallery * 0.9);
        }
      }
      // 底层檐廊立柱承接上层挑台，与檐柱同一柱网。
      for (const x of frontColumns) {
        place(timber, x, 0.32 + (storeys[1] - 0.32) / 2, d / 2 + gallery * 0.82, 0.26, storeys[1] - 0.32, 0.26);
      }
      place(timber, 0, storeys[1] - 0.16, d / 2 + gallery * 0.82, w + 0.3, 0.22, 0.24);
    } else {
      // 每层勾栏：三层以上的楼店要能看出楼层，而不是一整片高墙。
      for (let level = 1; level < storeys.length - 1; level++) {
        const y = storeys[level];
        place(timber, 0, y + 0.1, d / 2 + 0.22, w + 0.3, 0.16, 0.5);
        for (const x of frontColumns) {
          place(timber, x, y + 0.55, d / 2 + 0.22, 0.12, 0.9, 0.12);
        }
        place(timber, 0, y + 0.95, d / 2 + 0.22, w + 0.3, 0.12, 0.18);
      }
    }

    // 斗拱：托在檐下，不能穿透屋面；两跳都压在 bodyTop 之内。
    if ((TIMBER_SYSTEM.bracketArchetypes as string[]).includes(data.archetype)) {
      for (const x of frontColumns) {
        // 栌斗 hangs under the 额枋: the slab reaches bodyTop at the eave, so a
        // second, outward-projecting tier has no headroom left to stand in.
        place(timber, x, eavePostTop - 0.15, d / 2 - 0.05, 0.44, 0.3, 0.6);
      }
    }

    // 屋顶
    const geometry = buildRoofGeometry(spec);
    batches.roof.add(geometry, base.clone().multiply(trs(0, bodyTop, 0, 0, 1, 1, 1)));
    geometry.dispose();
    if (form === "lean-to") {
      const sideWall = buildLeanToSideWallGeometry(spec);
      wall.add(sideWall, base.clone().multiply(trs(0, bodyTop, 0, 0, 1, 1, 1)));
      sideWall.dispose();
    } else if (form === "gable" || form === "overhang") {
      const gableWall = buildGableWallGeometry(spec);
      wall.add(gableWall, base.clone().multiply(trs(0, bodyTop, 0, 0, 1, 1, 1)));
      gableWall.dispose();
    }

    const metrics = roofMetrics(spec);
    if (form !== "lean-to") {
      place(batches.ridge, 0, bodyTop + spec.rise + 0.06, 0, metrics.ridgeHalf * 2 + 0.2, 0.26, 0.36);
    } else {
      // The high edge of a lean-to rests on the rear wall, so that wall has to
      // rise to the roof; otherwise the back of the building stands open. Its
      // top stops just under the slab, leaving the rear fascia to close the gap.
      const bandHeight = Math.max(0.3, spec.rise - 0.12);
      const bandCentre = bodyTop + bandHeight / 2;
      place(wall, 0, bandCentre, -d / 2 + 0.05, metrics.halfWidth * 2, bandHeight, 0.1);
      for (const x of [-w * 0.3, 0, w * 0.3]) {
        place(timber, x, bandCentre, -d / 2 + 0.13, 0.22, bandHeight, 0.14);
      }
      place(timber, 0, bodyTop + bandHeight - 0.12, -d / 2 + 0.13, w + 0.2, 0.2, 0.16);
    }
    place(batches.ridge, 0, eaveLevels.stripCentre, metrics.halfDepth, metrics.halfWidth * 2, eaveLevels.stripHeight, 0.24);
    if (form !== "lean-to") {
      place(batches.ridge, 0, eaveLevels.stripCentre, -metrics.halfDepth, metrics.halfWidth * 2, eaveLevels.stripHeight, 0.24);
    }
    // 脊头与翘尖：两端各一块立脊，顶上加一枚外挑的脊尖，屋顶轮廓不再是一条方线。
    if (form !== "lean-to") {
      const tipX = metrics.ridgeHalf + 0.1;
      for (const side of [1, -1]) {
        place(batches.ridge, side * tipX, bodyTop + spec.rise + 0.34, 0, 0.26, 0.5, 0.32);
        place(batches.ridge, side * (tipX + 0.12), bodyTop + spec.rise + 0.66, 0, 0.32, 0.2, 0.2);
      }
    }
    // 屋架：椽沿坡排到脊下、檩横跨开间，两者都从 roof-geometry 的同一份纯计划出。
    // 它们不进 timber 批次：椽檩占全城约 9.6 万个三角面，要单独成批才能按距离整批开关。
    const rafters =
      data.structure.timberColor === NORTHERN_SONG_MATERIALS.timberDark
        ? batches.rafterDark
        : batches.rafterWarm;
    for (const member of planRoofRafters(spec)) {
      rafters.addBox(base.clone().multiply(roofMemberMatrix(member, bodyTop)));
    }
    for (const member of planRoofPurlins(spec)) {
      rafters.addBox(base.clone().multiply(roofMemberMatrix(member, bodyTop)));
    }
    // 博风板：悬山与硬山山面沿坡各一条，收在屋面外沿下方；歇山与单坡没有山面可收。
    for (const member of planRoofBargeBoards(spec)) {
      batches.ridge.addBox(base.clone().multiply(roofMemberMatrix(member, bodyTop)));
    }
    // 檐口瓦当与滴水瓦：每 0.42 m 一枚，前后檐各一排，压进 ridge 批次。
    for (const side of [1, -1]) {
      if (side < 0 && form === "lean-to") continue;
      const row = eaveTiles(metrics.halfWidth * 2, eaveLevels.stripCentre, side * (metrics.halfDepth + 0.02));
      batches.ridge.add(row, base.clone().multiply(trs(0, 0, 0, 0, 1, 1, 1)));
      row.dispose();
    }
    if (import.meta.env.DEV) {
      const structureHalf = (w + 0.2) / 2;
      const frontBeams: StructureBeam[] = [
        { y: eavePostTop + lintelHeight / 2, height: lintelHeight, start: -structureHalf, end: structureHalf },
      ];
      const rearBeams: StructureBeam[] = [
        { y: rearPostTop + 0.1, height: 0.2, start: -(w + 0.06) / 2, end: (w + 0.06) / 2 },
      ];
      const sideBeams: StructureBeam[] = [
        { y: Math.min(bodyTop - 0.3, 2.75), height: 0.2, start: -(d + 0.06) / 2, end: (d + 0.06) / 2 },
      ];
      for (const band of structureBands) {
        frontBeams.push({ y: band.bottom - 0.14, height: 0.28, start: -structureHalf, end: structureHalf });
        rearBeams.push({ y: band.bottom - 0.14, height: 0.28, start: -structureHalf, end: structureHalf });
        sideBeams.push({ y: band.bottom - 0.14, height: 0.28, start: -d / 2, end: d / 2 });
      }
      const stoneFoot = { foot: 0.32, top: 0.54 };
      const structureColumns: StructureColumn[] = frontColumns.map((x) => ({
        x,
        foot: 0.32,
        head: eavePostTop,
        width: 0.3,
        plinth: stoneFoot,
        normal: [-0.2, 0.1],
      }));
      if (open && opening > 4.4) {
        structureColumns.push({ x: 0, foot: 0.32, head: eavePostTop, width: 0.28, plinth: stoneFoot, normal: [-0.19, 0.09] });
      }
      const structureRearColumns: StructureColumn[] = rearColumns.map((x) => ({
        x,
        foot: 0.32,
        head: rearPostTop,
        width: 0.22,
        normal: [-0.13, 0.05],
      }));
      const structureGablePosts: StructureColumn[] = gablePosts.map((z) => ({
        x: z,
        foot: 0.32,
        head: headAt(z) - 0.02,
        width: 0.24,
        headroom: headAt(z),
        normal: [-0.04, 0.12],
      }));
      const strips: StructureEaveStrip[] = [
        { face: "front", y: eaveLevels.stripCentre, height: eaveLevels.stripHeight },
      ];
      if (form !== "lean-to") {
        strips.push({ face: "rear", y: eaveLevels.stripCentre, height: eaveLevels.stripHeight });
      }
      reportStreet({
        position: { x: building.position.x, z: building.position.z, rotationY: building.rotation },
        input: {
          buildingId: building.id,
          width: w,
          depth: d,
          floors: building.floors,
          plinthTop: 0.32,
          bodyTop,
          eavePostTop,
          storeys,
          front: {
            axis: "x",
            plane: d / 2,
            length: w,
            wallHead: headAt(d / 2 - 0.05),
            wallNormal: [-0.32, 0],
            endWalls: true,
            columns: structureColumns,
            beams: frontBeams,
            openings: structureFrontOpenings,
            walls: structureFrontWalls,
          },
          rear: {
            axis: "x",
            plane: -d / 2,
            length: w,
            wallHead: rearHead,
            wallNormal: [0, 0.32],
            endWalls: true,
            columns: structureRearColumns,
            beams: rearBeams,
            openings: [{ kind: "window", start: rearWindowOpening.start, end: rearWindowOpening.end, bottom: rearWindowOpening.bottom, top: rearWindowOpening.top }],
            walls: rearWallSegments,
          },
          side: {
            axis: "z",
            plane: w / 2,
            length: d,
            wallHead: bodyTop,
            wallNormal: [-0.32, 0],
            endWalls: true,
            columns: structureGablePosts,
            beams: sideBeams,
            openings: sideWindowOpenings.map((hole) => ({
              kind: "window" as const,
              start: hole.start,
              end: hole.end,
              bottom: hole.bottom,
              top: hole.top,
            })),
            walls: sideWallSegments,
          },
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
            rise: spec.rise,
            frontUnderside: headAt(d / 2 - 0.05),
            rearUnderside: rearHead,
            // A lean-to has no ridge: its high edge is the back eaves line.
            ridgeUnderside: undersideAt(0, form === "lean-to" ? -d / 2 : 0),
            roofTop: bodyTop + spec.rise,
            strips,
            tileCapY: eaveLevels.stripCentre,
            gableInfill:
              form === "hip"
                ? null
                : { base: eaveLevels.slabTop, apex: bodyTop + Math.max(0, spec.rise - ROOF_THICKNESS) },
            highEdge: form === "lean-to" ? bodyTop + Math.max(0.3, spec.rise - 0.12) : undefined,
          },
          ridge:
            form === "lean-to"
              ? null
              : { y: bodyTop + spec.rise + 0.06, height: 0.26, length: metrics.ridgeHalf * 2 + 0.2 },
          bands: structureBands,
        },
      });
    }
  }

  batches.geometries = {
    stone: batches.stone.build(),
    plaster: batches.plaster.build(),
    brick: batches.brick.build(),
    timberDark: batches.timberDark.build(),
    timberWarm: batches.timberWarm.build(),
    rafterDark: batches.rafterDark.build(),
    rafterWarm: batches.rafterWarm.build(),
    roof: batches.roof.build(),
    ridge: batches.ridge.build(),
    interior: batches.interior.build(),
  };
  batches.glowGeometry = buildWindowGlowGeometry(batches.glow);
  return batches;
}

export function TraditionalBuildingRenderer({
  buildings,
  onDoorClose,
}: {
  buildings: Building[];
  onDoorClose?: (buildingId: string) => void;
}) {
  const selectedId = useTownStore((s) => s.selectedBuildingId);
  const selectBuilding = useTownStore((s) => s.selectBuilding);
  const seed = useTownStore((s) => s.config.seed);
  const batches = useMemo(() => buildBatches(buildings, seed), [buildings, seed]);

  const doorGroups = useMemo(() => {
    const dark: Array<{ spec: DoorLeafSpec; index: number }> = [];
    const warm: Array<{ spec: DoorLeafSpec; index: number }> = [];
    for (const spec of batches.doorLeaves) {
      const target = spec.dark ? dark : warm;
      target.push({ spec, index: target.length });
    }
    return { dark, warm };
  }, [batches]);
  const doorByBuilding = useMemo(() => {
    const map = new Map<string, { spec: DoorLeafSpec; index: number; dark: boolean }>();
    for (const entry of doorGroups.dark) map.set(entry.spec.buildingId, { ...entry, dark: true });
    for (const entry of doorGroups.warm) map.set(entry.spec.buildingId, { ...entry, dark: false });
    return map;
  }, [doorGroups]);
  const doorDarkRef = useRef<THREE.InstancedMesh | null>(null);
  const doorWarmRef = useRef<THREE.InstancedMesh | null>(null);
  const doorDummy = useMemo(() => new THREE.Object3D(), []);
  // One shared unit box translated so its origin is the hinge, not the centre.
  const doorGeometry = useMemo(() => new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0, 0), []);
  const doorController = useRef<DoorController | null>(null);
  const onDoorCloseRef = useRef(onDoorClose);
  useEffect(() => {
    onDoorCloseRef.current = onDoorClose;
  }, [onDoorClose]);
  const doorDebug = useRef<{
    events: Array<{ buildingId: string; action: "open" | "close"; at: number; source: DoorSource }>;
    last: { buildingId: string; action: "open" | "close"; at: number; source: DoorSource } | null;
    openBuildingId: string | null;
    angle: number;
    leaves: number;
    doors: Array<{ buildingId: string; position: [number, number, number]; width: number; depth: number }>;
    clicks: number;
    requests: Array<{ buildingId: string; action: "open" | "close"; source: DoorSource; at: number }>;
    sources: { click: number; npc: number };
    active: number;
    states: Array<{ buildingId: string; phase: string; angle: number }>;
  } | null>(null);

  useEffect(() => () => doorGeometry.dispose(), [doorGeometry]);

  useLayoutEffect(() => {
    const dark = doorDarkRef.current;
    if (dark) {
      dark.count = doorGroups.dark.length;
      for (const entry of doorGroups.dark) writeDoorMatrix(dark, entry.spec, entry.index, 0, doorDummy);
      dark.instanceMatrix.needsUpdate = true;
    }
    const warm = doorWarmRef.current;
    if (warm) {
      warm.count = doorGroups.warm.length;
      for (const entry of doorGroups.warm) writeDoorMatrix(warm, entry.spec, entry.index, 0, doorDummy);
      warm.instanceMatrix.needsUpdate = true;
    }
  }, [doorGroups, doorDummy]);

  useEffect(() => {
    const enabled =
      import.meta.env.DEV ||
      (typeof window !== "undefined" && new URLSearchParams(window.location.search).has("audio-test"));
    if (!enabled) return;
    const debug = {
      events: [] as Array<{ buildingId: string; action: "open" | "close"; at: number; source: DoorSource }>,
      last: null as { buildingId: string; action: "open" | "close"; at: number; source: DoorSource } | null,
      openBuildingId: null as string | null,
      angle: 0,
      leaves: batches.doorLeaves.length,
      doors: batches.doorLeaves.map((spec) => ({
        buildingId: spec.buildingId,
        position: spec.eventPosition,
        width: spec.width,
        depth: spec.depth,
      })),
      clicks: 0,
      requests: [] as Array<{ buildingId: string; action: "open" | "close"; source: DoorSource; at: number }>,
      sources: { click: 0, npc: 0 },
      active: 0,
      states: [] as Array<{ buildingId: string; phase: string; angle: number }>,
    };
    doorDebug.current = debug;
    (window as unknown as { __ltDoorDebug?: typeof debug }).__ltDoorDebug = debug;
    return () => {
      const host = window as unknown as { __ltDoorDebug?: typeof debug };
      if (host.__ltDoorDebug === debug) delete host.__ltDoorDebug;
      if (doorDebug.current === debug) doorDebug.current = null;
    };
  }, [batches.doorLeaves.length]);

  const emitDoor = (spec: DoorLeafSpec, action: "open" | "close", source: DoorSource, at: number) => {
    window.dispatchEvent(
      new CustomEvent("lt-door-event", {
        detail: { buildingId: spec.buildingId, action, position: spec.eventPosition },
      })
    );
    const debug = doorDebug.current;
    if (!debug) return;
    const entry = { buildingId: spec.buildingId, action, at, source };
    debug.events.push(entry);
    if (debug.events.length > 80) debug.events.shift();
    debug.last = entry;
    if (action === "open") debug.openBuildingId = spec.buildingId;
    else if (debug.openBuildingId === spec.buildingId) debug.openBuildingId = null;
  };

  useEffect(() => {
    const controller = new DoorController(
      batches.doorLeaves.map((spec) => spec.buildingId),
      {
        onOpen: (buildingId, source, at) => {
          const entry = doorByBuilding.get(buildingId);
          if (entry) emitDoor(entry.spec, "open", source, at);
        },
        onClose: (buildingId, source, at) => {
          const entry = doorByBuilding.get(buildingId);
          if (entry) {
            emitDoor(entry.spec, "close", source, at);
            onDoorCloseRef.current?.(buildingId);
          }
        },
      }
    );
    doorController.current = controller;
    const onRequest = (event: Event) => {
      const detail = (event as CustomEvent<{ buildingId?: unknown; action?: unknown; source?: unknown }>).detail;
      if (!detail || typeof detail.buildingId !== "string") return;
      const action = detail.action === "close" ? "close" : detail.action === "open" ? "open" : null;
      if (!action) return;
      const source: "click" | "npc" = detail.source === "npc" ? "npc" : "click";
      const accepted = controller.request({ buildingId: detail.buildingId, action, source }, performance.now());
      const debug = doorDebug.current;
      if (debug && accepted) {
        debug.requests.push({ buildingId: detail.buildingId, action, source, at: performance.now() });
        if (debug.requests.length > 80) debug.requests.shift();
        debug.sources[source] += 1;
      }
    };
    window.addEventListener("lt-door-request", onRequest);
    return () => {
      window.removeEventListener("lt-door-request", onRequest);
      controller.dispose();
      if (doorController.current === controller) doorController.current = null;
    };
  }, [batches, doorByBuilding]);

  const requestDoor = (buildingId: string, source: "click" | "npc") => {
    const controller = doorController.current;
    if (!controller) return;
    controller.request({ buildingId, action: "open", source }, performance.now());
    const debug = doorDebug.current;
    if (debug) {
      if (source === "click") debug.clicks += 1;
      debug.sources[source] += 1;
    }
  };

  useFrame(() => {
    const controller = doorController.current;
    if (!controller) return;
    const updates = controller.update(performance.now());
    for (const pose of updates) {
      const entry = doorByBuilding.get(pose.buildingId);
      if (!entry) continue;
      const mesh = entry.dark ? doorDarkRef.current : doorWarmRef.current;
      if (!mesh) continue;
      writeDoorMatrix(mesh, entry.spec, entry.index, pose.angle, doorDummy);
      if (doorDebug.current) {
        doorDebug.current.angle = pose.angle;
        doorDebug.current.active = controller.activeCount();
        doorDebug.current.states = controller.poses().map((item) => ({
          buildingId: item.buildingId,
          phase: item.phase,
          angle: item.angle,
        }));
      }
    }
  });

  // 椽檩的远景档：判据是纯函数（roof-geometry.ts 的 roofTimberVisible / nearestBuildingGap），
  // 这里每 0.2 s 量一次「相机到最近一栋建筑外接球」的距离，把结论写进一个 group 的 visible。
  // 判定只做标量运算、不新建对象；外接球在 buildings 变化时算一次。
  const timberSpheres = useMemo(() => {
    const spheres = new Float32Array(buildings.length * 4);
    for (let index = 0; index < buildings.length; index += 1) {
      const building = buildings[index];
      spheres[index * 4] = building.position.x;
      spheres[index * 4 + 1] = building.height / 2;
      spheres[index * 4 + 2] = building.position.z;
      spheres[index * 4 + 3] = 0.5 * Math.hypot(building.width, building.height, building.depth);
    }
    return spheres;
  }, [buildings]);
  const timberRef = useRef<THREE.Group | null>(null);
  const timberVisible = useRef(true);
  const timberCheck = useRef(0);
  useFrame((state, delta) => {
    timberCheck.current -= delta;
    if (timberCheck.current > 0) return;
    timberCheck.current = ROOF_TIMBER_LOD.checkInterval;
    const camera = state.camera.position;
    const next = roofTimberVisible(
      nearestBuildingGap(camera.x, camera.y, camera.z, timberSpheres),
      camera.y,
      timberVisible.current
    );
    if (next === timberVisible.current) return;
    timberVisible.current = next;
    const group = timberRef.current;
    if (!group) return;
    for (let index = 0; index < group.children.length; index += 1) {
      group.children[index].visible = next;
    }
  });

/**
 * Wall patina: weathering streaks, patchy moss near the ground and a slow
 * brightness mottling, all driven by world position so the batched walls need no
 * UVs. `?wall=off` restores the flat colour for A/B captures.
 */
const WALL_PATINA =
  typeof window === "undefined" || new URLSearchParams(window.location.search).get("wall") !== "off";

/** Value noise + three-octave fBm; functions live at file scope, not in main(). */
const PATINA_NOISE = `
float wallHash(vec2 p) {
  p = fract(p * vec2(127.11, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float wallNoise(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = wallHash(cell);
  float b = wallHash(cell + vec2(1.0, 0.0));
  float c = wallHash(cell + vec2(0.0, 1.0));
  float d = wallHash(cell + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float wallFbm(vec2 p) {
  return 0.5 * wallNoise(p) + 0.25 * wallNoise(p * 2.03 + 5.7) + 0.125 * wallNoise(p * 4.01 - 3.1);
}
`;

function applyWallPatina(material: THREE.MeshLambertMaterial, strength: number, joints: boolean): void {
  // The cache key is set even when the patina is off so probes can still find the
  // wall batches (`?wall=off` must be identifiable, not invisible).
  material.customProgramCacheKey = () => "wall-patina-v1-" + strength + (joints ? "-joints" : "");
  if (!WALL_PATINA) return;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWallWorld;\nvarying vec3 vWallNormal;")
      .replace(
        "#include <begin_vertex>",
        [
          "#include <begin_vertex>",
          "vWallWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;",
          "vWallNormal = normalize(mat3(modelMatrix) * normal);",
        ].join("\n")
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\n#define WALL_PATINA " + strength.toFixed(2) + "\nvarying vec3 vWallWorld;\nvarying vec3 vWallNormal;\n" + PATINA_NOISE
      )
      // Vertical streaks: the sample is stretched in Y, so the pattern runs down
      // the wall the way rain and dirt actually do.
      .replace(
        "#include <color_fragment>",
        [
          "#include <color_fragment>",
          "float wallStreak = wallFbm(vec2((vWallWorld.x + vWallWorld.z) * 0.85, vWallWorld.y * 0.16));",
          "float wallWeather = 1.0 - 0.30 * WALL_PATINA * smoothstep(0.2, 0.8, wallStreak);",
          "float wallMottle = 1.0 + 0.09 * (wallFbm(vec2(vWallWorld.x, vWallWorld.z) * 4.0) - 0.5);",
          "diffuseColor.rgb *= wallWeather * wallMottle;",
          // Moss only where the wall meets the ground, and only in patches: the
          // height gate alone would paint a solid green skirting board.
          "float wallMossMap = wallFbm(vec2(vWallWorld.x * 1.6 + 11.0, vWallWorld.z * 1.6 - 5.0));",
          "float wallMossHeight = smoothstep(3.4, 0.5, vWallWorld.y);",
          "float wallMoss = wallMossHeight * smoothstep(0.34, 0.74, wallMossMap) * WALL_PATINA;",
          "diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.60, 0.72, 0.50), wallMoss * 0.8);",
          // Brick joints: the wall batch is merged and has no UVs, so the courses
          // are derived from world position, projected onto whichever axis the
          // face looks along (a cheap two-axis version of triplanar mapping).
          "vec3 wallAbsNormal = abs(vWallNormal);",
          "vec2 wallCourse = wallAbsNormal.x > wallAbsNormal.z ? vec2(vWallWorld.z, vWallWorld.y) : vec2(vWallWorld.x, vWallWorld.y);",
          "vec2 wallGrid = wallCourse * vec2(3.4, 7.6);",
          "vec2 wallInCell = abs(fract(wallGrid) - 0.5);",
          "float wallJoint = smoothstep(0.40, 0.50, max(wallInCell.x, wallInCell.y));",
          // Same anti-aliasing argument as the water octaves: once one pixel spans
          // most of a brick, the course pattern is noise, so fade it out.
          "float wallJointFade = 1.0 - smoothstep(0.35, 0.9, length(fwidth(wallGrid)));",
          joints ? "diffuseColor.rgb *= mix(1.0, mix(1.0, 0.78, wallJoint), wallJointFade);" : "",
        ].join("\n")
      );
  };
}
  // Lambert, not Standard: the palette is flat-shaded with roughness ≥ 0.8, so
  // the PBR specular lobe never shows, but it is paid for on every covered
  // pixel. Measured on the 1920×1080 bird's-eye: -1.0 ms for the whole town.
  const materials = useMemo(() => {
    const palette = NORTHERN_SONG_MATERIALS;
    const lit = (params: THREE.MeshLambertMaterialParameters): THREE.MeshLambertMaterial =>
      new THREE.MeshLambertMaterial(params);

    const timberDark = lit({ color: palette.timberDark });
    const timberWarm = lit({ color: palette.timberWarm });
    const plaster = lit({ color: palette.wallPlaster });
    const brick = lit({ color: palette.wallBrick });
    applyWallPatina(plaster, 0.7, false);
    applyWallPatina(brick, 0.5, true);
    return {
      stone: lit({ color: palette.stoneBank }),
      plaster,
      brick,
      timberDark,
      timberWarm,
      // 椽檩成批只为能整批开关，不该多出一份材质：直接复用木构那两份实例。
      rafterDark: timberDark,
      rafterWarm: timberWarm,
      roof: lit({
        color: "#ffffff",
        map: tileTexture(palette.roofTile),
        side: THREE.DoubleSide,
      }),
      ridge: lit({ color: palette.roofRidge }),
      interior: lit({ color: "#2c2620" }),
    };
  }, []);

  // 窗光：一批加法光面。白天只把材质 opacity 归零并整批不画，几何与材质都不重建；
  // 门控与四盏场地灯同一口径——都读太阳高度，不读固定黄昏窗。
  const glowLattice = useMemo(() => createWindowGlowLattice(), []);
  // 加法光面在 composer 的线性缓冲里叠得比旧 sRGB 缓冲更亮（实测约 1.5×），
  // 前墙与屋面上因此会浮出本不该那么显眼的窗光块。主通道按补偿增益压回来，
  // 泛光另用一份代理网格：同一份几何、同一张窗棂贴图，只活在 layer 1。
  const glowMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        color: "#ffffff",
        alphaMap: glowLattice ?? undefined,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    [glowLattice]
  );
  const glowProxyMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        color: "#ffffff",
        alphaMap: glowLattice ?? undefined,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    [glowLattice]
  );
  const glowRef = useRef<THREE.Mesh | null>(null);
  const glowProxyRef = useRef<THREE.Mesh | null>(null);
  const glowCheck = useRef(0);

  // Snow lies on the roof planes but not on the ridge: the bone of the roof
  // stays readable through the blanket, and the tiles keep their texture.
  const snowMaterial = useMemo(() => {
    const material = new THREE.MeshLambertMaterial({
      color: "#eef2ee",
      emissive: SNOW_SHEEN.clone(),
      emissiveIntensity: 0,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    // South-facing (sunlit) roof planes shed their blanket first; north-facing
    // slopes keep it. The merged roof geometry already sits in world space.
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = "varying vec3 vSnowNormal;\n" + shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n  vSnowNormal = normalize(mat3(modelMatrix) * normal);"
      );
      shader.fragmentShader = "varying vec3 vSnowNormal;\n" + shader.fragmentShader.replace(
        "#include <alphamap_fragment>",
        "#include <alphamap_fragment>\n  float sunFace = smoothstep(0.05, 0.85, normalize(vSnowNormal).z);\n  diffuseColor.a *= mix(1.0, 0.58, sunFace);"
      );
    };
    material.customProgramCacheKey = () => "roof-snow-sun-face:v1";
    return material;
  }, []);
  const snowRef = useRef<THREE.Mesh | null>(null);
  const snowLevel = useRef(0);
  const wetMaterial = useMemo(
    () =>
      new THREE.MeshPhongMaterial({
        color: "#202825",
        specular: "#9fb6ac",
        shininess: 90,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    []
  );
  const wetRef = useRef<THREE.Mesh | null>(null);
  const wetLevel = useRef(0);
  useEffect(
    () => () => {
      glowMaterial.dispose();
      glowProxyMaterial.dispose();
      glowLattice?.dispose();
      snowMaterial.dispose();
      wetMaterial.dispose();
    },
    [glowLattice, glowMaterial, glowProxyMaterial, snowMaterial, wetMaterial]
  );
  useEffect(
    () => () => {
      batches.glowGeometry?.dispose();
    },
    [batches]
  );

  // 窗光是唯一天黑必然存在的一批加法光面，正好当选择性泛光的稳定来源；
  // 代理网格用 set：只进泛光缓冲，主通道一眼都不画它。
  useEffect(() => {
    glowProxyRef.current?.layers.set(BLOOM_LAYER);
  }, [batches.glowGeometry]);
  useFrame((_, delta) => {
    // 0.25 s 一次，与 WeatherRig 的昼夜读数同频：只写标量，不新建任何对象。
    glowCheck.current -= delta;
    if (glowCheck.current > 0) return;
    glowCheck.current = 0.25;
    const engine = useSimulationStore.getState().simulation?.engine;
    const time = engine?.clock.time;
    const night = time
      ? solarState(time.minuteOfDay, time.calendar ? dayOfYear(time.calendar.gregorian) : 1).nightFactor
      : 0;
    const glowLevel = night * (MODULE_ADDITIVE_GAIN === 1 ? 1 : WINDOW_GLOW_GAIN);
    if (Math.abs(glowMaterial.opacity - glowLevel) > 0.004) glowMaterial.opacity = glowLevel;
    // 代理网格保持原始亮度，阈值看到的仍是改造前那份光。
    if (Math.abs(glowProxyMaterial.opacity - night) > 0.004) glowProxyMaterial.opacity = night;
    const mesh = glowRef.current;
    if (mesh) mesh.visible = night > 0.004;
    const proxy = glowProxyRef.current;
    if (proxy) proxy.visible = night > 0.004;

    const climate = engine?.weather.climateFor(engine.clock.totalMinutes);
    // Roof-sun and roof-shade sit on the same merged mesh; the shader below
    // keeps the sun-facing slope thinner, while this opacity follows their
    // area-weighted mean instead of the city-wide scalar.
    const roofSun = climate?.surfaces?.["roof-sun"].coverage ?? climate?.snowCoverage ?? 0;
    const roofShade = climate?.surfaces?.["roof-shade"].coverage ?? climate?.snowCoverage ?? 0;
    const snowTarget = (roofSun + roofShade) / 2;
    snowLevel.current += (snowTarget - snowLevel.current) * 0.12;
    snowMaterial.opacity = snowLevel.current * 0.62;
    // Snow is lit-only, so at night the blanket would vanish; a cold sheen keeps
    // it readable without turning the roof into a lantern.
    snowMaterial.emissiveIntensity = snowSheenIntensity(time?.minuteOfDay ?? 0, snowLevel.current);
    const snowMesh = snowRef.current;
    if (snowMesh) snowMesh.visible = snowLevel.current > 0.01;

    const wetTarget = Math.min(1, (climate?.surfaceWetness ?? 0) * 1.4);
    wetLevel.current += (wetTarget - wetLevel.current) * 0.12;
    wetMaterial.opacity = wetLevel.current * 0.3;
    const wetMesh = wetRef.current;
    if (wetMesh) wetMesh.visible = wetLevel.current > 0.01;
  });

  // One invisible proxy replaces a mesh per building: 63 boxes were 63 geometries,
  // 63 materials and 63 draw calls for the sole purpose of being clicked.
  const proxyGeometry = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const proxyMaterial = useMemo(
    () => new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    []
  );
  useEffect(
    () => () => {
      proxyGeometry.dispose();
      proxyMaterial.dispose();
    },
    [proxyGeometry, proxyMaterial]
  );
  const proxyRef = useRef<THREE.InstancedMesh | null>(null);
  const proxyCursor = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    const proxy = proxyRef.current;
    if (!proxy) return;
    for (let index = 0; index < buildings.length; index += 1) {
      const building = buildings[index];
      // The proxy covers the roof as well: a click on a gable slope used to pass
      // through the box top and land on the street behind it.
      proxyCursor.position.set(building.position.x, building.height * 0.7, building.position.z);
      proxyCursor.rotation.set(0, building.rotation, 0);
      proxyCursor.scale.set(building.width + 0.4, building.height * 1.4, building.depth + 0.4);
      proxyCursor.updateMatrix();
      proxy.setMatrixAt(index, proxyCursor.matrix);
    }
    proxy.count = buildings.length;
    proxy.instanceMatrix.needsUpdate = true;
    proxy.computeBoundingSphere();
  }, [buildings, proxyCursor]);

  const selected = buildings.find((b) => b.id === selectedId);

  return (
    <group>
      {(Object.keys(batches.geometries) as Array<keyof typeof materials>)
        .filter((key) => !(ROOF_TIMBER_BATCHES as ReadonlyArray<string>).includes(key))
        .map((key) => {
          const geometry = batches.geometries[key];
          if (!geometry) return null;
          return <mesh key={key} geometry={geometry} material={materials[key]} castShadow receiveShadow />;
        })}

      <group ref={timberRef} name="roof-timber-lod">
        {ROOF_TIMBER_BATCHES.map((key) => {
          const geometry = batches.geometries[key];
          if (!geometry) return null;
          return <mesh key={key} geometry={geometry} material={materials[key]} castShadow receiveShadow />;
        })}
      </group>

      {batches.geometries.roof && (
        <mesh
          ref={snowRef}
          name="roof-snow"
          geometry={batches.geometries.roof}
          material={snowMaterial}
          visible={false}
        />
      )}

      {batches.geometries.roof && (
        <mesh
          ref={wetRef}
          name="roof-wet"
          geometry={batches.geometries.roof}
          material={wetMaterial}
          visible={false}
        />
      )}

      {batches.glowGeometry && (
        <>
          <mesh
            ref={glowRef}
            name="window-glow"
            geometry={batches.glowGeometry}
            material={glowMaterial}
          />
          <mesh
            ref={glowProxyRef}
            name="window-glow-bloom"
            geometry={batches.glowGeometry}
            material={glowProxyMaterial}
          />
        </>
      )}

      {/* 实墙门扇：每栋一枚实例，静置角度与旧静态板门一致；点击门洞时绕左门轴转开。 */}
      <instancedMesh
        ref={doorDarkRef}
        name="building-door-leaves-dark"
        args={[doorGeometry, materials.timberDark, Math.max(1, doorGroups.dark.length)]}
        frustumCulled={false}
        castShadow
        receiveShadow
      />
      <instancedMesh
        ref={doorWarmRef}
        name="building-door-leaves-warm"
        args={[doorGeometry, materials.timberWarm, Math.max(1, doorGroups.warm.length)]}
        frustumCulled={false}
        castShadow
        receiveShadow
      />

      <instancedMesh
        ref={proxyRef}
        name="building-picking-proxy"
        args={[proxyGeometry, proxyMaterial, Math.max(1, buildings.length)]}
        frustumCulled={false}
        onClick={(event) => {
          event.stopPropagation();
          const index = event.instanceId;
          if (index === undefined) return;
          const building = buildings[index];
          if (!building) return;
          const door = doorByBuilding.get(building.id);
          if (door) {
            const cos = Math.cos(building.rotation);
            const sin = Math.sin(building.rotation);
            const dx = event.point.x - building.position.x;
            const dz = event.point.z - building.position.z;
            const localX = dx * cos - dz * sin;
            const localZ = dx * sin + dz * cos;
            const frontZ = door.spec.depth / 2 - 0.5;
            const doorHit =
              Math.abs(localX) <= door.spec.width / 2 + 0.25 &&
              localZ >= frontZ &&
              event.point.y >= 0.2 &&
              event.point.y <= 2.7;
            if (doorHit) requestDoor(door.spec.buildingId, "click");
          }
          selectBuilding(building.id);
        }}
      />

      {selected && (
        <mesh
          position={[selected.position.x, selected.height / 2 + 0.2, selected.position.z]}
          rotation={[0, selected.rotation, 0]}
        >
          <boxGeometry args={[selected.width + 0.5, selected.height + 0.6, selected.depth + 0.5]} />
          <meshBasicMaterial color="#3a8fd4" wireframe transparent opacity={0.65} />
        </mesh>
      )}
    </group>
  );
}
