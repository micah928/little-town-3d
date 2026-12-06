/**
 * Collector for the structural checker.
 *
 * The checker only answers questions about the numbers the renderer already
 * computed; this module keeps those verdicts together with the debug anchors
 * task 2.7 asks for (column axes, plinths, post heads, beam axes, eave and
 * ridge heights, opening boxes, bounding boxes) so the inspection page can draw
 * them without touching a single production vertex.
 *
 * Everything is stored in world metres. Pure data: no three, no React, no DOM.
 */

import { STRUCTURE_CODES, checkCompoundBlock, checkStreetBuilding } from "./structure-check";
import type {
  BlockStructureInput,
  StructureCode,
  StructureFace,
  StructureSnapshot,
  StreetStructureInput,
  Violation,
} from "./structure-check";

type Vec3 = [number, number, number];

export type StructureAnchorKind =
  | "column-axis"
  | "column-plinth"
  | "column-head"
  | "beam-axis"
  | "storey-line"
  | "eave-line"
  | "ridge-line"
  | "opening-box"
  | "bounding-box";

/** One debug segment, already in world metres. */
export interface StructureAnchor {
  kind: StructureAnchorKind;
  buildingId: string;
  from: Vec3;
  to: Vec3;
}

export interface StructureBuildingReport {
  buildingId: string;
  kind: "street" | "compound";
  floors: number;
  /** How many violations this building produced. */
  violations: number;
}

export interface StructureReportSnapshot {
  /** Street buildings plus compound blocks. */
  buildings: number;
  streets: number;
  blocks: number;
  violations: Violation[];
  byCode: Record<StructureCode, number>;
  bySeverity: { error: number; warn: number };
  anchors: StructureAnchor[];
  entries: StructureBuildingReport[];
}

/** Where a local frame sits inside the building base. */
export interface StructurePlacement {
  x: number;
  z: number;
  /** Radians about +Y, the renderers' `building.rotation` convention. */
  rotationY: number;
}

export interface StreetReportEntry {
  input: StreetStructureInput;
  position: StructurePlacement;
}

export interface CompoundReportEntry {
  input: BlockStructureInput;
  position: StructurePlacement;
  /** The `block(...)` root inside the building base: the frame the input is measured in. */
  frame: StructurePlacement;
}

const violations: Violation[] = [];
const anchors: StructureAnchor[] = [];
const entries: StructureBuildingReport[] = [];
let streets = 0;
let blocks = 0;

export interface StructureReportHandle {
  reportStreet: typeof reportStreet;
  reportCompound: typeof reportCompound;
  reset: typeof reset;
  snapshot: typeof snapshot;
}

export function reset(): void {
  violations.length = 0;
  anchors.length = 0;
  entries.length = 0;
  streets = 0;
  blocks = 0;
}

export function snapshot(): StructureReportSnapshot {
  const byCode = emptyCodeCounts();
  const bySeverity = { error: 0, warn: 0 };
  for (const violation of violations) {
    byCode[violation.code] += 1;
    bySeverity[violation.severity] += 1;
  }
  return {
    buildings: streets + blocks,
    streets,
    blocks,
    violations: violations.map((violation) => ({ ...violation })),
    byCode,
    bySeverity,
    anchors: anchors.map((anchor) => ({ ...anchor })),
    entries: entries.map((entry) => ({ ...entry })),
  };
}

function emptyCodeCounts(): Record<StructureCode, number> {
  const counts = {} as Record<StructureCode, number>;
  for (const code of STRUCTURE_CODES) counts[code] = 0;
  return counts;
}

/** Street house: one building, one structure input. */
export function reportStreet(entry: StreetReportEntry): void {
  const found = checkStreetBuilding(entry.input);
  streets += 1;
  collect(entry.input, entry.position, null, found);
  entries.push({
    buildingId: entry.input.buildingId,
    kind: "street",
    floors: entry.input.floors,
    violations: found.length,
  });
}

/** Compound block: one hall, wing or gate of a landmark. */
export function reportCompound(entry: CompoundReportEntry): void {
  const found = checkCompoundBlock(entry.input);
  blocks += 1;
  collect(entry.input, entry.position, entry.frame, found);
  entries.push({
    buildingId: entry.input.buildingId,
    kind: "compound",
    floors: entry.input.floors,
    violations: found.length,
  });
}

function collect(
  input: StructureSnapshot,
  position: StructurePlacement,
  frame: StructurePlacement | null,
  found: Violation[],
): void {
  for (const violation of found) violations.push(violation);
  buildAnchors(input, position, frame, anchors);
}

function identity(): StructurePlacement {
  return { x: 0, z: 0, rotationY: 0 };
}

/** Local frame, then building base, then world: the two rotations the renderers compose. */
function toWorld(local: Vec3, position: StructurePlacement, frame: StructurePlacement): Vec3 {
  const inFrameX = local[0] * Math.cos(frame.rotationY) + local[2] * Math.sin(frame.rotationY) + frame.x;
  const inFrameZ = -local[0] * Math.sin(frame.rotationY) + local[2] * Math.cos(frame.rotationY) + frame.z;
  const worldX = inFrameX * Math.cos(position.rotationY) + inFrameZ * Math.sin(position.rotationY) + position.x;
  const worldZ = -inFrameX * Math.sin(position.rotationY) + inFrameZ * Math.cos(position.rotationY) + position.z;
  return [worldX, local[1], worldZ];
}

function facePoint(face: StructureFace, along: number, y: number): Vec3 {
  return face.axis === "x" ? [along, y, face.plane] : [face.plane, y, along];
}

function normalShift(face: StructureFace, along: number, y: number, shift: number): Vec3 {
  return face.axis === "x" ? [along, y, face.plane + shift] : [face.plane + shift, y, along];
}

function buildAnchors(
  input: StructureSnapshot,
  position: StructurePlacement,
  frame: StructurePlacement | null,
  out: StructureAnchor[],
): void {
  const root = frame ?? identity();
  const buildingId = buildingIdOf(input);
  const push = (kind: StructureAnchorKind, from: Vec3, to: Vec3): void => {
    out.push({ kind, buildingId, from: toWorld(from, position, root), to: toWorld(to, position, root) });
  };

  for (const face of [input.front, input.rear, input.side]) {
    for (const column of face.columns) {
      const foot = column.plinth ? column.plinth.foot : column.foot;
      push("column-axis", facePoint(face, column.x, foot - 0.12), facePoint(face, column.x, column.head - 0.02));
      if (column.plinth) {
        const half = Math.max(0.24, column.width);
        const level = column.plinth.foot;
        const corners: Vec3[] = [
          facePoint(face, column.x - half, level),
          facePoint(face, column.x + half, level),
          normalShift(face, column.x + half, level, -half),
          normalShift(face, column.x - half, level, -half),
          normalShift(face, column.x - half, level, half),
          normalShift(face, column.x + half, level, half),
        ];
        for (let index = 0; index < 4; index += 1) {
          push("column-plinth", corners[index], corners[(index + 1) % 4]);
        }
        push("column-plinth", corners[4], corners[5]);
        push("column-plinth", corners[5], corners[4]);
      }
      const tick = Math.max(0.24, column.width);
      push("column-head", facePoint(face, column.x - tick, column.head), facePoint(face, column.x + tick, column.head));
    }
    for (const beam of face.beams) {
      push("beam-axis", facePoint(face, beam.start, beam.y), facePoint(face, beam.end, beam.y));
      push(
        "beam-axis",
        facePoint(face, beam.end, beam.y - beam.height / 2),
        facePoint(face, beam.end, beam.y + beam.height / 2),
      );
    }
    for (const opening of face.openings) {
      const bottomLeft = facePoint(face, opening.start, opening.bottom);
      const bottomRight = facePoint(face, opening.end, opening.bottom);
      const topLeft = facePoint(face, opening.start, opening.top);
      const topRight = facePoint(face, opening.end, opening.top);
      push("opening-box", bottomLeft, bottomRight);
      push("opening-box", topLeft, topRight);
      push("opening-box", bottomLeft, topLeft);
      push("opening-box", bottomRight, topRight);
      const centre = (opening.start + opening.end) / 2;
      push(
        "opening-box",
        normalShift(face, centre, opening.bottom, -0.08),
        normalShift(face, centre, opening.bottom, 0.08),
      );
    }
  }

  const eaveHalf = input.eave.length / 2;
  for (const strip of input.roof.strips) {
    const plane = strip.face === "front" ? input.eave.halfDepth : -input.eave.halfDepth;
    const low = strip.y - strip.height / 2;
    const high = strip.y + strip.height / 2;
    push("eave-line", [-eaveHalf, strip.y, plane], [eaveHalf, strip.y, plane]);
    push("eave-line", [-eaveHalf, low, plane], [-eaveHalf, high, plane]);
    push("eave-line", [eaveHalf, low, plane], [eaveHalf, high, plane]);
  }

  if (input.ridge) {
    const half = input.ridge.length / 2;
    const low = input.ridge.y - input.ridge.height / 2;
    const high = input.ridge.y + input.ridge.height / 2;
    push("ridge-line", [-half, input.ridge.y, 0], [half, input.ridge.y, 0]);
    push("ridge-line", [-half, low, 0], [-half, high, 0]);
    push("ridge-line", [half, low, 0], [half, high, 0]);
  }

  for (const level of input.storeys) {
    push("storey-line", [-input.width / 2, level, input.front.plane], [input.width / 2, level, input.front.plane]);
    push("storey-line", [input.side.plane, level, -input.depth / 2], [input.side.plane, level, input.depth / 2]);
  }

  const halfWidth = input.width / 2;
  const halfDepth = input.depth / 2;
  const top = Math.max(
    input.roof.roofTop,
    input.ridge ? input.ridge.y + input.ridge.height / 2 : 0,
    input.eave.slabTop,
  );
  const box: Vec3[] = [
    [-halfWidth, 0, -halfDepth],
    [halfWidth, 0, -halfDepth],
    [halfWidth, 0, halfDepth],
    [-halfWidth, 0, halfDepth],
    [-halfWidth, top, -halfDepth],
    [halfWidth, top, -halfDepth],
    [halfWidth, top, halfDepth],
    [-halfWidth, top, halfDepth],
  ];
  const edges: Array<[number, number]> = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  for (const [start, end] of edges) push("bounding-box", box[start], box[end]);
}

function buildingIdOf(input: StructureSnapshot): string {
  const candidate = input as { buildingId?: unknown };
  return typeof candidate.buildingId === "string" ? candidate.buildingId : "unknown";
}

const handle: StructureReportHandle = { reportStreet, reportCompound, reset, snapshot };

if (import.meta.env.DEV) {
  (globalThis as { __structureReport?: StructureReportHandle }).__structureReport = handle;
}

export function structureReportHandle(): StructureReportHandle {
  return handle;
}
