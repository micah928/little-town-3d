import * as THREE from "three";
import type { RiverSystem } from "../../world/types";
import { riverDistance } from "../../world/river/river-geometry";

export const RIVER_WATER_Y = -0.24;
const WATER_Y = RIVER_WATER_Y;
const BANK_Y = 0.13;
const QUAY_FOOT_Y = -0.5;
const COPING_Y = 0.2;
const COPING_WIDTH = 0.6;
const SAND_EDGE = 0.58;
const SAND_OUTER_Y = 0.16;
const SAND_INNER_Y = -0.36;
const BANK_SUBDIVISIONS = 3;
/** Arc-length spacing of the render-only centre line, in world metres. */
const RIVER_SAMPLE_STEP = 1.9;
const CURVE_SAMPLE_STEP = 1.35;
/** Cross-section stations from south bank (-1) to north bank (+1). */
const BED_STATIONS = [-1, -0.94, -0.84, -0.7, -0.52, -0.32, -0.12, 0, 0.12, 0.32, 0.52, 0.7, 0.84, 0.94, 1];

export interface RiverRing {
  cx: number;
  cz: number;
  nx: number;
  nz: number;
  tx: number;
  tz: number;
  /** Cumulative distance from the first centre-line point. */
  arc: number;
}

interface Point {
  x: number;
  y: number;
  z: number;
}

function normalize2(x: number, z: number): { x: number; z: number } {
  const len = Math.hypot(x, z) || 1;
  return { x: x / len, z: z / len };
}

/**
 * The world centre line is deliberately coarse (33 points) because the walk and
 * waterway networks depend on its identity. The renderer resamples it by arc
 * length instead of changing that shared data: 1-2 m spacing, denser through a
 * bend, so the water edge stays a continuous curve rather than a chain of long
 * chords.
 */
export function riverRings(river: RiverSystem): RiverRing[] {
  const pts = river.centerline;
  if (pts.length < 2) return [];
  const dense: Array<{ x: number; z: number }> = [{ x: pts[0].x, z: pts[0].z }];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (length < 1e-6) continue;
    const previous = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 2)];
    const before = normalize2(a.x - previous.x, a.z - previous.z);
    const after = normalize2(next.x - b.x, next.z - b.z);
    const turn = Math.acos(THREE.MathUtils.clamp(before.x * after.x + before.z * after.z, -1, 1));
    const step = turn > 0.12 ? CURVE_SAMPLE_STEP : RIVER_SAMPLE_STEP;
    const count = Math.max(1, Math.ceil(length / step));
    for (let k = 0; k < count; k++) {
      const t = k / count;
      dense.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
    }
  }
  dense.push({ x: pts[pts.length - 1].x, z: pts[pts.length - 1].z });

  const rings: RiverRing[] = [];
  let arc = 0;
  for (let i = 0; i < dense.length; i++) {
    const current = dense[i];
    const previous = dense[Math.max(0, i - 1)];
    const next = dense[Math.min(dense.length - 1, i + 1)];
    const tangent = normalize2(next.x - previous.x, next.z - previous.z);
    if (i > 0) arc += Math.hypot(current.x - previous.x, current.z - previous.z);
    rings.push({
      cx: current.x,
      cz: current.z,
      nx: -tangent.z,
      nz: tangent.x,
      tx: tangent.x,
      tz: tangent.z,
      arc,
    });
  }
  return rings;
}

function offset(ring: RiverRing, distance: number, y: number): Point {
  return { x: ring.cx + ring.nx * distance, y, z: ring.cz + ring.nz * distance };
}

function bedHeight(river: RiverSystem, ring: RiverRing, station: number): number {
  const bank = Math.abs(station);
  const profile = 0.045 + 0.955 * Math.pow(1 - bank, 1.55);
  const ripple =
    0.075 * (1 - bank) * Math.sin(ring.arc * 0.19 + station * 4.7) +
    0.035 * (1 - bank) * Math.sin(ring.arc * 0.43 - station * 7.1 + 1.2);
  return WATER_Y - river.depth * profile - ripple;
}

function bedPoint(river: RiverSystem, ring: RiverRing, station: number): Point {
  return { x: ring.cx + ring.nx * station * (river.width / 2), y: bedHeight(river, ring, station), z: ring.cz + ring.nz * station * (river.width / 2) };
}

function sandWidth(position: number, side: number): number {
  const phase = side > 0 ? 0 : 2.1;
  const broad = 0.5 + 0.5 * Math.sin(position * 0.34 + phase);
  const bar = 0.5 + 0.5 * Math.sin(position * 0.13 + 1.3 + phase);
  return 1.1 + 1.5 * broad * broad * (0.4 + 0.6 * bar);
}

function quad(positions: number[], a: Point, b: Point, c: Point, d: Point, hint: Point): void {
  const ux = b.x - a.x;
  const uy = b.y - a.y;
  const uz = b.z - a.z;
  const vx = c.x - a.x;
  const vy = c.y - a.y;
  const vz = c.z - a.z;
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const flip = nx * hint.x + ny * hint.y + nz * hint.z < 0;
  const ring = flip ? [a, d, c, b] : [a, b, c, d];
  for (const index of [0, 1, 2, 0, 2, 3]) {
    const q = ring[index];
    positions.push(q.x, q.y, q.z);
  }
}

/** Fixed winding (up), used by the water sheet so flow data stays aligned. */
function flatQuad(positions: number[], a: Point, b: Point, c: Point, d: Point): void {
  for (const q of [a, b, c, a, c, d]) positions.push(q.x, q.y, q.z);
}

function geometry(
  positions: number[],
  colors?: number[],
  flow?: number[],
  flowDir?: number[]
): THREE.BufferGeometry | null {
  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  if (colors && colors.length === positions.length) {
    geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  }
  if (flow && flow.length === (positions.length / 3) * 2) {
    geo.setAttribute("aFlow", new THREE.Float32BufferAttribute(flow, 2));
  }
  if (flowDir && flowDir.length === (positions.length / 3) * 2) {
    geo.setAttribute("aFlowDir", new THREE.Float32BufferAttribute(flowDir, 2));
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/** Vertex tints keep one material batch from reading as a flat painted strip. */
function paintSand(positions: number[]): number[] {
  const wet = new THREE.Color("#7A6748");
  const dry = new THREE.Color("#D9BE83");
  const colors: number[] = [];
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i];
    const y = positions[i + 1];
    const z = positions[i + 2];
    const t = THREE.MathUtils.clamp((y - SAND_INNER_Y) / (SAND_OUTER_Y - SAND_INNER_Y), 0, 1);
    const grain = 0.94 + 0.04 * Math.sin(x * 1.7 + z * 2.3) + 0.02 * Math.sin(x * 0.53 - z * 1.1);
    colors.push(
      (wet.r + (dry.r - wet.r) * t) * grain,
      (wet.g + (dry.g - wet.g) * t) * grain,
      (wet.b + (dry.b - wet.b) * t) * grain
    );
  }
  return colors;
}

function paintBank(positions: number[], river: RiverSystem, half: number): number[] {
  const stone = new THREE.Color("#8C887C");
  const earth = new THREE.Color("#7C7362");
  const damp = new THREE.Color("#5F5B50");
  const inner = half + COPING_WIDTH;
  const span = Math.max(0.001, river.width / 2 + river.bankWidth - inner);
  const colors: number[] = [];
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i];
    const z = positions[i + 2];
    const patch = 0.5 + 0.5 * Math.sin(x * 0.21 + z * 0.37) * Math.sin(x * 0.07 - z * 0.11);
    const mix = THREE.MathUtils.clamp(patch * 0.45, 0, 0.45);
    const grain = 0.94 + 0.05 * Math.sin(x * 1.3 - z * 0.9);
    const lateral = riverDistance(river, { x, z });
    const t = THREE.MathUtils.clamp((lateral - inner) / span, 0, 1);
    const wet = 1 - THREE.MathUtils.smoothstep(t, 0, 0.3);
    colors.push(
      (stone.r + (earth.r - stone.r) * mix) * grain * (1 - 0.24 * wet) + damp.r * 0.24 * wet,
      (stone.g + (earth.g - stone.g) * mix) * grain * (1 - 0.24 * wet) + damp.g * 0.24 * wet,
      (stone.b + (earth.b - stone.b) * mix) * grain * (1 - 0.24 * wet) + damp.b * 0.24 * wet
    );
  }
  return colors;
}

/** The bed is a real shallow-to-deep section, not a second water plate. */
function paintBed(positions: number[], river: RiverSystem): number[] {
  const sand = new THREE.Color("#C7B183");
  const gravel = new THREE.Color("#8A806C");
  const silt = new THREE.Color("#46524C");
  const colors: number[] = [];
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i];
    const y = positions[i + 1];
    const z = positions[i + 2];
    const depth = THREE.MathUtils.clamp((WATER_Y - y) / Math.max(0.1, river.depth), 0, 1);
    const color = sand.clone().lerp(gravel, THREE.MathUtils.smoothstep(depth, 0.05, 0.5)).lerp(silt, THREE.MathUtils.smoothstep(depth, 0.45, 1));
    const grain = 0.93 + 0.05 * Math.sin(x * 1.9 + z * 1.3) + 0.02 * Math.sin(x * 0.41 - z * 0.77);
    colors.push(color.r * grain, color.g * grain, color.b * grain);
  }
  return colors;
}

export interface RiverRibbon {
  water: THREE.BufferGeometry | null;
  /** Shallow-to-deep river bed, visible through the translucent water. */
  bed: THREE.BufferGeometry | null;
  /** Silt strip between the waterline and the stone quay. */
  sand: THREE.BufferGeometry | null;
  bank: THREE.BufferGeometry | null;
  quay: THREE.BufferGeometry | null;
  coping: THREE.BufferGeometry | null;
}

/** Water sheet, river bed, gravel banks, silt bars and stone quay walls. */
export function buildRiverRibbon(river: RiverSystem): RiverRibbon {
  const ring = riverRings(river);
  if (ring.length < 2) {
    return { water: null, bed: null, sand: null, bank: null, quay: null, coping: null };
  }
  const half = river.width / 2;
  const outer = half + river.bankWidth;
  const water: number[] = [];
  const flow: number[] = [];
  const flowDir: number[] = [];
  const bed: number[] = [];
  const sand: number[] = [];
  const bank: number[] = [];
  const quay: number[] = [];
  const coping: number[] = [];
  const up: Point = { x: 0, y: 1, z: 0 };

  for (let i = 0; i < ring.length - 1; i++) {
    const a = ring[i];
    const b = ring[i + 1];

    const aLeft = offset(a, half, WATER_Y);
    const bLeft = offset(b, half, WATER_Y);
    const bRight = offset(b, -half, WATER_Y);
    const aRight = offset(a, -half, WATER_Y);
    flatQuad(water, aLeft, bLeft, bRight, aRight);
    for (const vertex of [
      { arc: a.arc, lateral: 1, ring: a },
      { arc: b.arc, lateral: 1, ring: b },
      { arc: b.arc, lateral: -1, ring: b },
      { arc: a.arc, lateral: 1, ring: a },
      { arc: b.arc, lateral: -1, ring: b },
      { arc: a.arc, lateral: -1, ring: a },
    ]) {
      flow.push(vertex.arc, vertex.lateral * half);
      flowDir.push(vertex.ring.tx, vertex.ring.tz);
    }

    for (const side of [1, -1]) {
      const w0 = sandWidth(a.arc, side);
      const w1 = sandWidth(b.arc, side);
      quad(
        sand,
        offset(a, side * (half - SAND_EDGE), SAND_OUTER_Y),
        offset(a, side * (half - SAND_EDGE - w0), SAND_INNER_Y),
        offset(b, side * (half - SAND_EDGE - w1), SAND_INNER_Y),
        offset(b, side * (half - SAND_EDGE), SAND_OUTER_Y),
        up
      );

      for (let k = 0; k < BANK_SUBDIVISIONS; k++) {
        const t0 = k / BANK_SUBDIVISIONS;
        const t1 = (k + 1) / BANK_SUBDIVISIONS;
        const l0 = half + COPING_WIDTH + (outer - half - COPING_WIDTH) * t0;
        const l1 = half + COPING_WIDTH + (outer - half - COPING_WIDTH) * t1;
        quad(
          bank,
          offset(a, side * l0, BANK_Y),
          offset(a, side * l1, BANK_Y),
          offset(b, side * l1, BANK_Y),
          offset(b, side * l0, BANK_Y),
          up
        );
      }

      quad(
        coping,
        offset(a, side * (half - 0.12), COPING_Y),
        offset(a, side * (half + COPING_WIDTH), COPING_Y),
        offset(b, side * (half + COPING_WIDTH), COPING_Y),
        offset(b, side * (half - 0.12), COPING_Y),
        up
      );
      quad(
        coping,
        offset(a, side * (half - 0.12), BANK_Y),
        offset(a, side * (half - 0.12), COPING_Y),
        offset(b, side * (half - 0.12), COPING_Y),
        offset(b, side * (half - 0.12), BANK_Y),
        { x: -side * a.nx, y: 0, z: -side * a.nz }
      );
      const inward: Point = { x: -side * a.nx, y: 0, z: -side * a.nz };
      quad(
        quay,
        offset(a, side * half, BANK_Y),
        offset(a, side * half, QUAY_FOOT_Y),
        offset(b, side * half, QUAY_FOOT_Y),
        offset(b, side * half, BANK_Y),
        inward
      );
    }

    for (let s = 0; s < BED_STATIONS.length - 1; s++) {
      const s0 = BED_STATIONS[s];
      const s1 = BED_STATIONS[s + 1];
      flatQuad(
        bed,
        bedPoint(river, a, s0),
        bedPoint(river, a, s1),
        bedPoint(river, b, s1),
        bedPoint(river, b, s0)
      );
    }
  }

  return {
    water: geometry(water, undefined, flow, flowDir),
    bed: geometry(bed, paintBed(bed, river)),
    sand: geometry(sand, paintSand(sand)),
    bank: geometry(bank, paintBank(bank, river, half)),
    quay: geometry(quay),
    coping: geometry(coping),
  };
}
