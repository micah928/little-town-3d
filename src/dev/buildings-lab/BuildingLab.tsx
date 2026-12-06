import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import type { ReactElement } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { Building } from "../../world/types";
import { generateTown } from "../../world/generation";
import { cityConfig } from "../../world/city-scale";
import { ARCHETYPE_RULES } from "../../data/styles/northern-song/architecture-config";
import { NORTHERN_SONG_MATERIALS as M } from "../../data/styles/northern-song/material-config";
import { Lighting } from "../../render/scene/Lighting";
import { TraditionalBuildingRenderer } from "../../render/traditional-buildings/TraditionalBuildingRenderer";
import type {
  StructureAnchorKind,
  StructureReportHandle,
} from "../../render/traditional-buildings/structure-report";

/**
 * Dev-only building lab: one archetype, one building, one fixed camera angle.
 * It exists so a single street house can be inspected and screen-captured as
 * evidence while every house still shares TraditionalBuildingRenderer.
 */

export const LAB_ARCHETYPES = [
  "house",
  "storefront",
  "teahouse",
  "restaurant",
  "inn",
  // 组团地标走 compound-layout 路径，柱网/山墙的整改必须能在同一套机位下取证
  "yamen",
  "temple",
  "school",
  "courtyard-mansion",
] as const;
export type LabArchetype = (typeof LAB_ARCHETYPES)[number];

export const LAB_VIEWS = [
  "front",
  "gable",
  "under-eave",
  "roof",
  "closeup-door",
  "closeup-wallhead",
  "closeup-gable-roof",
  "hall-front",
  "closeup-wing",
] as const;
export type LabView = (typeof LAB_VIEWS)[number];

export const READOUT_ID = "building-lab-readout";
/** Close-up framing numbers on their own line: one long line would run off the 1000 px clip. */
export const FRAMING_ID = "building-lab-framing";

const CANVAS_WIDTH = 1000;
const CANVAS_HEIGHT = 700;
const FOV = 35;
/** Framing slack around the measured geometry, so nothing is ever clipped. */
const MARGIN = 1.06;
const GROUP_NAME = "lab-building";
/** The renderer's picking proxy is an invisible box taller than the roof; it must not drive framing. */
const PROXY_NAME = "building-picking-proxy";
/** Under-eave view: the eye sits at this fraction of the eave height and looks up at the eave. */
const EAVE_EYE = 0.55;
/** Under-eave framing floor: the building must cover at least this share of the frame width. */
const EAVE_WIDTH_SHARE = 0.55;
/** Close-ups aim at one joint, so they get their own field of view and framing slack. */
// 70 so every archetype's mandated 2.5-3 m eye distance and its >=40% share hold at once.
const CLOSEUP_DOOR_FOV = 70;
const CLOSEUP_DOOR_MARGIN = 1.04;
const CLOSEUP_WALLHEAD_FOV = 40;
const CLOSEUP_GABLE_FOV = 45;
/** Eye height for the doorway close-up, and the eave-side eye drop for the wall-head one. */
const DOOR_EYE_HEIGHT = 1.5;
const WALLHEAD_EYE_DROP = 0.65;
/** Close-ups read the same facade the renderer builds, so a few of its constants are mirrored. */
const PLINTH_TOP = 0.32;
const DOOR_FRAME_WIDTH = 0.14;
const DOOR_SUPPORT_GAP = 0.44;
const DOOR_SUPPORT_WIDTH = 0.3;
/** Where the renderer puts each half-open leaf and how wide it is, as fractions of the opening. */
const DOOR_LEAF_CENTRE = 0.33;
const DOOR_LEAF_WIDTH = 0.28;
/** Clearance kept in frame around a close-up joint. */
const CLOSEUP_PAD = 0.1;

interface ViewSpec {
  /** Camera elevation above the aim point, in degrees; negative looks upward. */
  elevationDeg: number;
  /** Rotation away from the facade normal (+Z) toward the gable (+X), in degrees. */
  azimuthDeg: number;
  /** Field of view override; close-ups widen it so the mandated distance still fits. */
  fov?: number;
  /** Framing slack override. */
  margin?: number;
  /** Framing floor: tighten the distance when the building covers less than this share of the width. */
  minWidthShare?: number;
  /** Close-ups aim at one joint instead of the whole building. */
  closeup?: boolean;
}

const VIEW_SPECS: Record<LabView, ViewSpec> = {
  front: { elevationDeg: 10, azimuthDeg: 0 },
  gable: { elevationDeg: 8, azimuthDeg: 90 },
  // The real under-eave elevation is solved in placement(): the eye sits at
  // EAVE_EYE of the eave height, so this value is a seed only.
  "under-eave": { elevationDeg: -10, azimuthDeg: 0, minWidthShare: EAVE_WIDTH_SHARE },
  roof: { elevationDeg: 55, azimuthDeg: 30 },
  // 组团地标的正堂被门屋挡住，10° 的正面机位只能看到门屋；抬到 38° 越过门屋
  // 才看得到正堂的柱、门、额枋与二层窗，站位与其余机位同一套取景算式。
  "hall-front": { elevationDeg: 38, azimuthDeg: 0 },
  // 厢房门朝院心，方位角由 closeupFocus 按门所在的一侧现算，这里的 90° 只是兜底。
  "closeup-wing": {
    elevationDeg: 0,
    azimuthDeg: 90,
    fov: CLOSEUP_DOOR_FOV,
    margin: CLOSEUP_DOOR_MARGIN,
    closeup: true,
  },
  "closeup-door": {
    elevationDeg: 0,
    azimuthDeg: 0,
    fov: CLOSEUP_DOOR_FOV,
    margin: CLOSEUP_DOOR_MARGIN,
    closeup: true,
  },
  "closeup-wallhead": {
    elevationDeg: 0,
    azimuthDeg: 0,
    fov: CLOSEUP_WALLHEAD_FOV,
    closeup: true,
  },
  "closeup-gable-roof": {
    elevationDeg: 0,
    azimuthDeg: 65,
    fov: CLOSEUP_GABLE_FOV,
    closeup: true,
  },
};

export interface LabParams {
  archetype: LabArchetype;
  variant: number;
  view: LabView;
  /** `?structure=1` overlays the structure check anchors; off by default so shots stay comparable. */
  structure: boolean;
}

export function readLabParams(search: string): LabParams {
  const query = new URLSearchParams(search);
  const archetype = LAB_ARCHETYPES.find((candidate) => candidate === query.get("archetype")) ?? "house";
  const view = LAB_VIEWS.find((candidate) => candidate === query.get("view")) ?? "front";
  const raw = Number(query.get("variant") ?? "0");
  const variant = Number.isInteger(raw) && raw >= 0 ? raw : 0;
  return { archetype, view, variant, structure: query.get("structure") === "1" };
}

/** Deterministic pick: matching archetype, ids sorted ascending, then index. */
export function selectArchetypeBuilding(
  buildings: Building[],
  archetype: LabArchetype,
  variant: number
): Building | null {
  const matches = buildings
    .filter((building) => building.historical?.archetype === archetype)
    .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  return matches[variant] ?? null;
}

const LAB_WORLD = generateTown({ config: cityConfig("stage7") });

function measureGeometry(root: THREE.Object3D): THREE.Box3 {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const part = new THREE.Box3();
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || mesh.name === PROXY_NAME) return;
    if (!mesh.geometry) return;
    mesh.geometry.computeBoundingBox();
    const local = mesh.geometry.boundingBox;
    if (!local) return;
    part.copy(local).applyMatrix4(mesh.matrixWorld);
    box.union(part);
  });
  return box;
}

/** The eight corners of an axis-aligned box, in a stable order. */
function boxCorners(
  x0: number, x1: number, y0: number, y1: number, z0: number, z1: number
): THREE.Vector3[] {
  const points: THREE.Vector3[] = [];
  for (let index = 0; index < 8; index += 1) {
    points.push(new THREE.Vector3(index & 1 ? x1 : x0, index & 2 ? y1 : y0, index & 4 ? z1 : z0));
  }
  return points;
}

function cornersOf(box: THREE.Box3): THREE.Vector3[] {
  return boxCorners(box.min.x, box.max.x, box.min.y, box.max.y, box.min.z, box.max.z);
}


interface Fit {
  distance: number;
  /** Share of the frame width the measured box covers at that distance. */
  widthShare: number;
  /** Share of the frame height the measured box covers at that distance. */
  heightShare: number;
}

/**
 * Smallest camera distance along dir for which every point stays inside the
 * frustum. Closed form of |offset| <= tan(fov/2) * (distance + depth).
 */
function fitCamera(
  camera: THREE.PerspectiveCamera,
  points: THREE.Vector3[],
  target: THREE.Vector3,
  dir: THREE.Vector3,
  fovDeg: number,
  margin: number,
  minWidthShare?: number
): Fit {
  const forward = dir.clone().negate();
  const reference = Math.abs(forward.y) > 0.99 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(reference, forward).normalize();
  const up = new THREE.Vector3().crossVectors(forward, right).normalize();
  const tanY = Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
  const tanX = tanY * camera.aspect;
  let distance = 0;
  let halfWidth = 0;
  let halfHeight = 0;
  const corner = new THREE.Vector3();
  for (const point of points) {
    corner.copy(point).sub(target);
    const along = corner.dot(forward);
    const horizontal = Math.abs(corner.dot(right));
    const vertical = Math.abs(corner.dot(up));
    halfWidth = Math.max(halfWidth, horizontal);
    halfHeight = Math.max(halfHeight, vertical);
    distance = Math.max(distance, vertical / tanY - along, horizontal / tanX - along);
  }
  let fitted = distance * margin;
  // A framing floor only ever tightens: the wide, low houses already satisfy it,
  // so their composition is untouched and only tall, narrow framing moves.
  if (minWidthShare !== undefined) {
    fitted = Math.min(fitted, halfWidth / (tanX * minWidthShare));
  }
  return {
    distance: fitted,
    widthShare: halfWidth / (tanX * fitted),
    heightShare: halfHeight / (tanY * fitted),
  };
}

function directionAt(view: LabView, elevationDeg: number, rotation: number): THREE.Vector3 {
  const elevation = THREE.MathUtils.degToRad(elevationDeg);
  const azimuth = THREE.MathUtils.degToRad(VIEW_SPECS[view].azimuthDeg);
  return new THREE.Vector3(
    Math.sin(azimuth) * Math.cos(elevation),
    Math.sin(elevation),
    Math.cos(azimuth) * Math.cos(elevation)
  )
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), rotation)
    .normalize();
}

interface CloseupFocus {
  /** Points that must stay in frame, in the building's local frame (+z is the facade). */
  points: THREE.Vector3[];
  /** Aim point of the close-up, in the building's local frame. */
  target: THREE.Vector3;
  /** Eye height above the street, in the building's local frame. */
  eyeY: number;
  /** 门不在 +z 面上时（厢房的门朝院心），用它覆盖机位方位角。 */
  azimuthDeg?: number;
}

/** 组团里带门的厢房/配房：门都开在朝院心的 ±x 面上。 */
const WING_ROLES = new Set([
  "wing",
  "office",
  "waiting-hall",
  "classroom",
  "study",
  "library",
  "kitchen",
  "servant-room",
  "storehouse",
  "dormitory",
  "monk-cell",
]);

function wingFocus(building: Building): CloseupFocus {
  const wings = (building.historical?.compound?.parts ?? [])
    .filter((part) => WING_ROLES.has(part.role))
    .sort((a, b) => b.z - a.z || a.x - b.x);
  const wing = wings[0];
  // 寺院没有配房，退回门屋正面，避免空焦点。
  if (!wing) return closeupFocus(building, "closeup-door");
  // 与渲染器同一口径：局部 +z 转到朝院心的一侧，门面因此落在 ±x 上。
  const side = wing.x >= 0 ? -1 : 1;
  const faceX = wing.x + side * (wing.width / 2 + 0.02);
  const door = Math.min(1.6, Math.max(1.0, wing.depth * 0.34));
  const halfWidth = door / 2 + DOOR_FRAME_WIDTH + 0.02 + 0.22 + CLOSEUP_PAD;
  const doorHeight = Math.min(2.4, wing.height - 0.6);
  return {
    points: boxCorners(
      Math.min(faceX - side * 0.5, faceX + side * 0.25),
      Math.max(faceX - side * 0.5, faceX + side * 0.25),
      -0.02,
      doorHeight + 0.25,
      wing.z - halfWidth,
      wing.z + halfWidth
    ),
    target: new THREE.Vector3(faceX, PLINTH_TOP + doorHeight / 2, wing.z),
    eyeY: DOOR_EYE_HEIGHT,
    azimuthDeg: side > 0 ? 90 : -90,
  };
}

function closeupFocus(building: Building, view: LabView): CloseupFocus {
  const data = building.historical;
  const w = building.width;
  const d = building.depth;
  const h = building.height;
  const facade = d / 2;
  if (view === "closeup-door") {
    // Mirrors the renderer: a storefront archetype opens 0.7w, everyone else
    // keeps a solid door of min(1.1, 0.32w) flanked by two support posts.
    const open = Boolean(data?.facade.storefrontEnabled) && Boolean(data && ARCHETYPE_RULES[data.archetype].storefront);
    const opening = open ? w * 0.7 : Math.min(1.1, w * 0.32);
    const solid = Math.min(1.1, w * 0.32);
    const doorHeight = Math.min(h - 0.5, 2.9);
    // An open shopfront is 0.7w wide, so its middle is empty bay: frame the leaf the
    // renderer half-opens instead, which also brings one jamb post into shot.
    const leafX = open ? opening * DOOR_LEAF_CENTRE : 0;
    const halfWidth = open
      ? (opening * DOOR_LEAF_WIDTH) / 2 + DOOR_FRAME_WIDTH + DOOR_SUPPORT_GAP + CLOSEUP_PAD
      : solid / 2 + DOOR_FRAME_WIDTH + DOOR_SUPPORT_GAP + DOOR_SUPPORT_WIDTH + CLOSEUP_PAD;
    return {
      points: boxCorners(
        leafX - halfWidth,
        leafX + halfWidth,
        -0.02,
        doorHeight + 0.2,
        facade - 0.5,
        facade + 0.25
      ),
      target: new THREE.Vector3(leafX, PLINTH_TOP + doorHeight / 2, facade),
      eyeY: DOOR_EYE_HEIGHT,
    };
  }
  if (view === "closeup-wing") return wingFocus(building);
  if (view === "closeup-wallhead") {
    // Post head, lintel and slab underside all sit inside this band.
    const halfWidth = Math.min(1.4, w * 0.25);
    return {
      points: boxCorners(-halfWidth, halfWidth, h - 0.95, h + 0.35, facade - 0.45, facade + 0.3),
      target: new THREE.Vector3(0, h - 0.05, facade),
      eyeY: h - WALLHEAD_EYE_DROP,
    };
  }
  const eaves = (data?.roof.eavesDepth ?? 0.9) * (data?.roof.form === "overhang" ? 1.15 : 1);
  const gableOver = data?.roof.form === "overhang" ? 0.5 : 0;
  const rise = (d / 2) * (data?.roof.pitch ?? 0.6);
  const apexX = w / 2 + eaves + gableOver;
  const apexY = h + rise;
  return {
    points: boxCorners(w / 2 - 0.7, apexX + 0.4, apexY - 1.6, apexY + 0.35, -1.6, 1.6),
    target: new THREE.Vector3(apexX, apexY - 0.35, 0),
    eyeY: h * 0.8,
  };
}

interface Placement {
  target: THREE.Vector3;
  dir: THREE.Vector3;
  distance: number;
  fit: Fit;
  /** Eye height of the close-ups, for the readout. */
  eyeY?: number;
}

function placement(
  camera: THREE.PerspectiveCamera,
  box: THREE.Box3,
  building: Building,
  view: LabView
): Placement {
  const spec = VIEW_SPECS[view];
  const fov = spec.fov ?? FOV;
  const margin = spec.margin ?? MARGIN;
  if (spec.closeup) {
    // Solve in the building's local frame, then rotate the result into place:
    // the measured renderer geometry and the mirrored facade constants live there.
    const focus = closeupFocus(building, view);
    const azimuth = THREE.MathUtils.degToRad(focus.azimuthDeg ?? spec.azimuthDeg);
    const dy = focus.eyeY - focus.target.y;
    let distance = Math.max(2, Math.abs(dy));
    let dir = new THREE.Vector3(Math.sin(azimuth), 0, Math.cos(azimuth));
    let fit = fitCamera(camera, focus.points, focus.target, dir, fov, margin, spec.minWidthShare);
    for (let step = 0; step < 3; step += 1) {
      const horizontal = Math.sqrt(Math.max(0.04, distance * distance - dy * dy));
      const pitch = Math.atan2(dy, horizontal);
      const cos = Math.cos(pitch);
      dir = new THREE.Vector3(Math.sin(azimuth) * cos, Math.sin(pitch), Math.cos(azimuth) * cos).normalize();
      fit = fitCamera(camera, focus.points, focus.target, dir, fov, margin, spec.minWidthShare);
      distance = fit.distance;
    }
    const axis = new THREE.Vector3(0, 1, 0);
    return {
      target: focus.target.clone().applyAxisAngle(axis, building.rotation),
      dir: dir.clone().applyAxisAngle(axis, building.rotation),
      distance,
      fit,
      eyeY: focus.eyeY,
    };
  }
  const center = box.getCenter(new THREE.Vector3());
  if (view !== "under-eave") {
    const target = center.clone();
    const dir = directionAt(view, spec.elevationDeg, building.rotation);
    const fit = fitCamera(camera, cornersOf(box), target, dir, fov, margin);
    return { target, dir, distance: fit.distance, fit };
  }
  // Aim at the eave line, then solve the elevation that puts the eye at
  // EAVE_EYE of the eave height: the camera ends up below the eave, looking up.
  const target = new THREE.Vector3(center.x, building.height, center.z);
  const eyeY = building.height * EAVE_EYE;
  const points = cornersOf(box);
  let dir = directionAt(view, spec.elevationDeg, building.rotation);
  let fit = fitCamera(camera, points, target, dir, fov, margin, spec.minWidthShare);
  for (let step = 0; step < 2; step += 1) {
    const rise = THREE.MathUtils.clamp((target.y - eyeY) / fit.distance, -1, 1);
    dir = directionAt(view, -THREE.MathUtils.radToDeg(Math.asin(rise)), building.rotation);
    fit = fitCamera(camera, points, target, dir, fov, margin, spec.minWidthShare);
  }
  return { target, dir, distance: fit.distance, fit };
}
interface LabStats {
  triangles: number;
  calls: number;
  /** Camera framing of a close-up, kept for the readout. */
  framing?: string;
}

// Counts the merged batches themselves so the readout is available on the very
// first frame (no dependency on a rendered frame's gl.info), keeping captures
// deterministic. The transparent picking proxy is not part of the picture.
function countGeometry(root: THREE.Object3D): LabStats {
  let triangles = 0;
  let calls = 0;
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || mesh.name === PROXY_NAME) return;
    const index = mesh.geometry.getIndex();
    const position = mesh.geometry.getAttribute("position");
    triangles += Math.floor((index ? index.count : position ? position.count : 0) / 3);
    calls += 1;
  });
  return { triangles, calls };
}

function framingLabel(placed: Placement): string {
  return [
    placed.eyeY === undefined ? "" : `eye ${placed.eyeY.toFixed(2)} m`,
    `dist ${placed.distance.toFixed(2)} m`,
    `wshare ${placed.fit.widthShare.toFixed(2)}`,
    `hshare ${placed.fit.heightShare.toFixed(2)}`,
  ]
    .filter((part) => part.length > 0)
    .join("  |  ");
}

interface LabCameraDebug {
  view: LabView;
  fov: number;
  distance: number;
  eye: [number, number, number];
  target: [number, number, number];
  widthShare: number;
  heightShare: number;
}

function CameraRig({
  building,
  view,
  onStats,
}: {
  building: Building;
  view: LabView;
  onStats: (stats: LabStats) => void;
}): null {
  const camera = useThree((state) => state.camera);
  const scene = useThree((state) => state.scene);
  const invalidate = useThree((state) => state.invalidate);

  useLayoutEffect(() => {
    const perspective = camera as THREE.PerspectiveCamera;
    const group = scene.getObjectByName(GROUP_NAME);
    if (!group) return;
    const box = measureGeometry(group);
    if (box.isEmpty()) return;
    const placed = placement(perspective, box, building, view);
    perspective.fov = VIEW_SPECS[view].fov ?? FOV;
    perspective.up.set(0, 1, 0);
    perspective.position.copy(placed.target).addScaledVector(placed.dir, placed.distance);
    perspective.lookAt(placed.target);
    perspective.updateProjectionMatrix();
    perspective.updateMatrixWorld();
    const debug: LabCameraDebug = {
      view,
      fov: perspective.fov,
      distance: placed.distance,
      eye: [perspective.position.x, perspective.position.y, perspective.position.z],
      target: [placed.target.x, placed.target.y, placed.target.z],
      widthShare: placed.fit.widthShare,
      heightShare: placed.fit.heightShare,
    };
    (window as unknown as { __labDebug?: LabCameraDebug }).__labDebug = debug;
    invalidate();
    onStats({
      ...countGeometry(group),
      framing: VIEW_SPECS[view].closeup ? framingLabel(placed) : undefined,
    });
  }, [camera, scene, invalidate, building, view, onStats]);

  return null;
}

/** One colour per anchor family, so a screenshot can be read without a legend tooltip. */
const ANCHOR_COLORS: Record<StructureAnchorKind, number> = {
  "column-axis": 0xffd24a,
  "column-plinth": 0xff8a3d,
  "column-head": 0xff5f5f,
  "beam-axis": 0x4ac3ff,
  "storey-line": 0x9d8cff,
  "eave-line": 0x63e6a8,
  "ridge-line": 0xff5ad1,
  "opening-box": 0xfff27a,
  "bounding-box": 0x8899aa,
};

/**
 * Debug overlay for the structure report: line segments in world space, drawn from
 * the same numbers the checker read. It lives in the lab only — src/render never
 * gains debug geometry, and the production bundle never sees this file.
 */
function StructureOverlay({ buildingId }: { buildingId: string }): ReactElement | null {
  const [geometry, setGeometry] = useState<THREE.BufferGeometry | null>(null);
  useLayoutEffect(() => {
    const handle = (window as unknown as { __structureReport?: StructureReportHandle }).__structureReport;
    if (!handle) return;
    const anchors = handle.snapshot().anchors.filter((anchor) => anchor.buildingId === buildingId);
    if (anchors.length === 0) return;
    const positions: number[] = [];
    const colors: number[] = [];
    const color = new THREE.Color();
    for (const anchor of anchors) {
      color.setHex(ANCHOR_COLORS[anchor.kind]);
      positions.push(...anchor.from, ...anchor.to);
      colors.push(color.r, color.g, color.b, color.r, color.g, color.b);
    }
    const next = new THREE.BufferGeometry();
    next.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    next.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    setGeometry(next);
    return () => next.dispose();
  }, [buildingId]);
  if (!geometry) return null;
  return (
    <lineSegments geometry={geometry} frustumCulled={false} renderOrder={10}>
      <lineBasicMaterial vertexColors transparent opacity={0.92} depthTest={false} />
    </lineSegments>
  );
}

export function BuildingLab(): ReactElement {
  const params = useMemo(() => readLabParams(window.location.search), []);
  const building = useMemo(
    () => selectArchetypeBuilding(LAB_WORLD.buildings, params.archetype, params.variant),
    [params]
  );
  const buildings = useMemo(() => (building ? [building] : []), [building]);
  const offset = useMemo<[number, number, number]>(
    () => (building ? [-building.position.x, 0, -building.position.z] : [0, 0, 0]),
    [building]
  );
  const [stats, setStats] = useState<LabStats | null>(null);
  const onStats = useCallback((next: LabStats) => setStats(next), []);

  const readout = building
    ? [
        building.historical?.archetype ?? params.archetype,
        building.id,
        `${building.width.toFixed(1)} x ${building.depth.toFixed(1)} x ${building.height.toFixed(1)} (w x d x h m)`,
        `variant ${params.variant}`,
        `view ${params.view}`,
        stats ? `${stats.triangles} tris` : "measuring",
        stats ? `${stats.calls} draw calls` : "",
      ]
        .filter((part) => part.length > 0)
        .join("  |  ")
    : `no ${params.archetype} at variant ${params.variant}`;

  if (!building) {
    return (
      <div style={{ font: "13px ui-monospace, monospace", padding: 12 }} id={READOUT_ID}>
        {readout}
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: 8 }}>
      <Canvas
        dpr={1}
        shadows
        style={{ width: CANVAS_WIDTH, height: CANVAS_HEIGHT, display: "block", background: "#cfd9d4" }}
        camera={{ fov: FOV, near: 0.05, far: 600, position: [12, 12, 12] }}
        gl={{ antialias: true, alpha: false }}
      >
        <color attach="background" args={["#cfd9d4"]} />
        <Lighting
          shadows
          bounds={16}
          sunIntensity={1.95}
          skyColor="#dbe6dd"
          groundColor="#cfc3a8"
          fillIntensity={1.55}
        />
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[80, 80]} />
          <meshStandardMaterial color={M.groundEarth} roughness={1} />
        </mesh>
        <group name={GROUP_NAME} position={offset}>
          <TraditionalBuildingRenderer buildings={buildings} />
        </group>
        {params.structure ? (
          // Sibling group with the same offset: anchors are reported in world space,
          // and the lab shifts each building to the origin for framing.
          <group position={offset}>
            <StructureOverlay buildingId={building.id} />
          </group>
        ) : null}
        <CameraRig building={building} view={params.view} onStats={onStats} />
      </Canvas>
      <div
        id={READOUT_ID}
        style={{
          font: "12px/1.6 ui-monospace, SFMono-Regular, Consolas, monospace",
          color: "#1d2a33",
          whiteSpace: "nowrap",
        }}
      >
        {readout}
      </div>
      {stats?.framing ? (
        <div
          id={FRAMING_ID}
          style={{
            font: "12px/1.6 ui-monospace, SFMono-Regular, Consolas, monospace",
            color: "#1d2a33",
            whiteSpace: "nowrap",
          }}
        >
          {stats.framing}
        </div>
      ) : null}
    </div>
  );
}
