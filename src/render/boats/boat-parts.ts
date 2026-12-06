import * as THREE from "three";
import { boatPreset, type BoatType } from "../../world/boats/boat-presets";

/** The river surface sits below the waterway datum (y = 0); see render/town/river-ribbon.ts. */
export const BOAT_WATERLINE_Y = -0.24;
/** Past this camera distance a boat is parked off-stage instead of posed. */
export const BOAT_HIDE_DISTANCE = 420;
/** Upper bound on simultaneously rendered boats; the default fleet is 12. */
export const BOAT_CAPACITY = 32;

export type BoatPartId = "hull" | "cabin" | "mast" | "flag" | "oars" | "crew" | "cargo";
export type BoatColorSlot = "hull" | "cabin" | "mast" | "flag" | "crew" | "cargo";

export interface BoatPartSpec {
  id: BoatPartId;
  geometry: THREE.BufferGeometry;
  /** Instances written per boat: 1 for a single part, N for oars/crew/cargo slots. */
  instancesPerBoat: number;
  colorSlot: BoatColorSlot;
}

/**
 * Type-specific silhouette knobs. Fractions keep the preset table the single
 * source of truth for length, width and mast height.
 */
export interface BoatProportions {
  /** Fraction of preset.length. */
  cabinLength: number;
  /** Fraction of preset.width. */
  cabinBeam: number;
  /** Fraction of preset.length. */
  cabinHeight: number;
  /** Fraction of preset.length; negative moves the cabin toward the stern. */
  cabinZ: number;
  /** Fraction of preset.length; positive moves the mast toward the bow. */
  mastZ: number;
  /** Multiplier on the unit pole radius. */
  mastThickness: number;
  /** Fraction of preset.length. */
  oarLength: number;
  /** Fraction of preset.length. */
  flagScale: number;
}

export const BOAT_PROPORTIONS: Record<BoatType, BoatProportions> = {
  caochuan: {
    cabinLength: 0.36,
    cabinBeam: 0.66,
    cabinHeight: 0.1,
    cabinZ: -0.16,
    mastZ: 0.14,
    mastThickness: 2,
    oarLength: 0.3,
    flagScale: 0.075,
  },
  freighter: {
    cabinLength: 0.26,
    cabinBeam: 0.64,
    cabinHeight: 0.095,
    cabinZ: -0.24,
    mastZ: 0.12,
    mastThickness: 1.8,
    oarLength: 0.3,
    flagScale: 0.075,
  },
  passenger: {
    cabinLength: 0.44,
    cabinBeam: 0.74,
    cabinHeight: 0.115,
    cabinZ: -0.1,
    mastZ: 0.28,
    mastThickness: 1.6,
    oarLength: 0.28,
    flagScale: 0.085,
  },
  combo: {
    cabinLength: 0.34,
    cabinBeam: 0.7,
    cabinHeight: 0.105,
    cabinZ: -0.12,
    mastZ: 0.22,
    mastThickness: 1.7,
    oarLength: 0.28,
    flagScale: 0.08,
  },
  pleasure: {
    cabinLength: 0.4,
    cabinBeam: 0.72,
    cabinHeight: 0.12,
    cabinZ: -0.08,
    mastZ: 0.26,
    mastThickness: 1.4,
    oarLength: 0.3,
    flagScale: 0.09,
  },
  fishing: {
    cabinLength: 0.24,
    cabinBeam: 0.7,
    cabinHeight: 0.13,
    cabinZ: -0.12,
    mastZ: 0.16,
    mastThickness: 1,
    oarLength: 0.3,
    flagScale: 0.1,
  },
};

export interface CrewSeat {
  /** Fraction of preset.width. */
  x: number;
  /** Fraction of preset.length. */
  z: number;
}

/** 船工 seats: stern boatman first, then rowers along both gunwales. */
export const CREW_SEATS: readonly CrewSeat[] = [
  { x: 0, z: -0.42 },
  { x: 0.4, z: 0.02 },
  { x: -0.4, z: 0.02 },
  { x: 0.4, z: -0.12 },
  { x: -0.4, z: -0.12 },
  { x: 0, z: 0.3 },
];

export interface CargoSlot {
  /** Fraction of preset.width. */
  x: number;
  /** Fraction of preset.length, relative to the cargo anchor. */
  z: number;
  /** Stack layer: 0 lies on the deck, 1 sits on top of it. */
  layer: number;
}

/** Two-by-two crates, two layers high; lower layer fills first. */
export const CARGO_SLOTS: readonly CargoSlot[] = [
  { x: -0.17, z: -0.05, layer: 0 },
  { x: 0.17, z: -0.05, layer: 0 },
  { x: -0.17, z: 0.05, layer: 0 },
  { x: 0.17, z: 0.05, layer: 0 },
  { x: -0.17, z: -0.05, layer: 1 },
  { x: 0.17, z: -0.05, layer: 1 },
  { x: -0.17, z: 0.05, layer: 1 },
  { x: 0.17, z: 0.05, layer: 1 },
];

export interface BoatPalette {
  hull: THREE.Color;
  cabin: THREE.Color;
  mast: THREE.Color;
  flag: THREE.Color;
  crew: THREE.Color;
  cargo: THREE.Color;
}

const FLAG_COLOUR = "#8c3b2e";
const CREW_COLOUR = "#5a4a35";
const CARGO_COLOUR = "#b09362";

function paletteOf(type: BoatType): BoatPalette {
  const preset = boatPreset(type);
  return {
    hull: new THREE.Color(preset.hullColour),
    cabin: new THREE.Color(preset.cabinColour),
    mast: new THREE.Color(preset.mastColour),
    flag: new THREE.Color(FLAG_COLOUR),
    crew: new THREE.Color(CREW_COLOUR),
    cargo: new THREE.Color(CARGO_COLOUR),
  };
}

export const BOAT_PALETTES: Record<BoatType, BoatPalette> = {
  caochuan: paletteOf("caochuan"),
  freighter: paletteOf("freighter"),
  passenger: paletteOf("passenger"),
  combo: paletteOf("combo"),
  pleasure: paletteOf("pleasure"),
  fishing: paletteOf("fishing"),
};

/**
 * One shared material for every part: instance colours carry the preset
 * palette, so the base colour must stay white (sRGB would multiply the tint
 * twice). DoubleSide keeps the open hull rim and the cabin arch visible.
 */
export const BOAT_MATERIAL = new THREE.MeshStandardMaterial({
  color: "#ffffff",
  roughness: 0.82,
  metalness: 0,
  side: THREE.DoubleSide,
});

type HullPoint = [number, number];

interface HullSection {
  z: number;
  halfWidth: number;
  sheer: number;
}

/** t = 0 at the stern, t = 1 at the bow. Canonical hull: waterline y = 0. */
function sectionAt(t: number): HullSection {
  const body = Math.sin(Math.PI * t);
  const halfWidth = 0.5 * (0.1 + 0.9 * Math.pow(body, 0.55));
  const bow = Math.max(0, (t - 0.66) / 0.34);
  const stern = Math.max(0, (0.16 - t) / 0.16);
  return {
    z: t - 0.5,
    halfWidth,
    sheer: 0.24 + bow * bow * 0.32 + stern * stern * 0.09,
  };
}

function sectionProfile(section: HullSection): HullPoint[] {
  const w = section.halfWidth;
  const s = section.sheer;
  return [
    [-w, s],
    [-w * 0.99, s * 0.55],
    [-w * 0.94, -0.2],
    [-w * 0.72, -0.66],
    [-w * 0.36, -0.92],
    [0, -1],
    [w * 0.36, -0.92],
    [w * 0.72, -0.66],
    [w * 0.94, -0.2],
    [w * 0.99, s * 0.55],
    [w, s],
  ];
}

function pushTriangle(
  target: number[],
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number
): void {
  target.push(ax, ay, az, bx, by, bz, cx, cy, cz);
}

function geometryFrom(positions: number[]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  // Vertices are unshared per triangle, so the normals come out faceted: the
  // planked look comes for free.
  geometry.computeVertexNormals();
  return geometry;
}

/** 平底汴河船: upswept bow and stern, flat chine, closed deck inside the sheer. */
function hullGeometry(): THREE.BufferGeometry {
  const stations = [0, 0.05, 0.14, 0.3, 0.5, 0.7, 0.86, 0.96, 1];
  const sections = stations.map(sectionAt);
  const profiles = sections.map(sectionProfile);
  const positions: number[] = [];

  for (let i = 0; i < sections.length - 1; i++) {
    const a = profiles[i];
    const b = profiles[i + 1];
    const za = sections[i].z;
    const zb = sections[i + 1].z;
    for (let j = 0; j < a.length - 1; j++) {
      pushTriangle(positions, a[j][0], a[j][1], za, b[j][0], b[j][1], zb, b[j + 1][0], b[j + 1][1], zb);
      pushTriangle(positions, a[j][0], a[j][1], za, b[j + 1][0], b[j + 1][1], zb, a[j + 1][0], a[j + 1][1], za);
    }

    // 舷墙: close the sheer rim down to the recessed deck.
    const sheerA = sections[i].sheer;
    const sheerB = sections[i + 1].sheer;
    const deckA = sheerA - 0.1;
    const deckB = sheerB - 0.1;
    const rimA = sections[i].halfWidth;
    const rimB = sections[i + 1].halfWidth;
    const deckWA = rimA * 0.96;
    const deckWB = rimB * 0.96;
    pushTriangle(positions, -rimA, sheerA, za, -deckWA, deckA, za, -deckWB, deckB, zb);
    pushTriangle(positions, -rimA, sheerA, za, -deckWB, deckB, zb, -rimB, sheerB, zb);
    pushTriangle(positions, rimA, sheerA, za, deckWA, deckA, za, deckWB, deckB, zb);
    pushTriangle(positions, rimA, sheerA, za, deckWB, deckB, zb, rimB, sheerB, zb);

    // Deck floor.
    pushTriangle(positions, -deckWA, deckA, za, -deckWB, deckB, zb, deckWB, deckB, zb);
    pushTriangle(positions, -deckWA, deckA, za, deckWB, deckB, zb, deckWA, deckA, za);
  }

  // Stern and bow caps.
  const ends = [
    { profile: profiles[0], z: sections[0].z },
    { profile: profiles[profiles.length - 1], z: sections[sections.length - 1].z },
  ];
  for (const end of ends) {
    let centreX = 0;
    let centreY = 0;
    for (const point of end.profile) {
      centreX += point[0];
      centreY += point[1];
    }
    centreX /= end.profile.length;
    centreY /= end.profile.length;
    for (let j = 0; j < end.profile.length - 1; j++) {
      pushTriangle(
        positions,
        centreX,
        centreY,
        end.z,
        end.profile[j][0],
        end.profile[j][1],
        end.z,
        end.profile[j + 1][0],
        end.profile[j + 1][1],
        end.z
      );
    }
  }

  return geometryFrom(positions);
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const sources = parts.map((part) => (part.index ? part.toNonIndexed() : part));
  let total = 0;
  for (const source of sources) total += source.getAttribute("position").count;
  const positions = new Float32Array(total * 3);
  const normals = new Float32Array(total * 3);
  let offset = 0;
  sources.forEach((source, index) => {
    const position = source.getAttribute("position") as THREE.BufferAttribute;
    const normal = source.getAttribute("normal") as THREE.BufferAttribute;
    positions.set(position.array as Float32Array, offset);
    normals.set(normal.array as Float32Array, offset);
    offset += position.count * 3;
    if (source !== parts[index]) source.dispose();
    parts[index].dispose();
  });
  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  merged.computeBoundingSphere();
  return merged;
}

/** 篷舱: plank walls under a barrel roof, one unit high and one unit long. */
function cabinGeometry(): THREE.BufferGeometry {
  const walls = new THREE.BoxGeometry(1, 0.55, 1);
  walls.translate(0, 0.275, 0);
  const roof = new THREE.CylinderGeometry(0.5, 0.5, 1.02, 10, 1, false, -Math.PI / 2, Math.PI);
  roof.rotateX(-Math.PI / 2);
  roof.scale(1, 0.9, 1);
  roof.translate(0, 0.55, 0);
  return mergeParts([walls, roof]);
}

/** Unit mast: tapered pole, yard, two shrouds. Base sits at y = 0, top at y = 1. */
function mastGeometry(): THREE.BufferGeometry {
  const pieces: THREE.BufferGeometry[] = [];
  const pole = new THREE.CylinderGeometry(0.028, 0.05, 1, 6);
  pole.translate(0, 0.5, 0);
  pieces.push(pole);

  const yard = new THREE.BoxGeometry(0.92, 0.035, 0.035);
  yard.translate(0, 0.86, 0);
  pieces.push(yard);

  for (const side of [-1, 1]) {
    const shroud = new THREE.BoxGeometry(0.022, 0.97, 0.022);
    shroud.translate(0, 0.485, 0);
    shroud.rotateZ(Math.atan2(side * 0.36, 0.9));
    shroud.translate(side * 0.36, 0, 0);
    pieces.push(shroud);
  }
  return mergeParts(pieces);
}

/** Banner hanging from a short yard; origin at the mast top. */
function flagGeometry(): THREE.BufferGeometry {
  const bar = new THREE.BoxGeometry(0.96, 0.04, 0.04);
  bar.translate(0.48, 0, 0);
  const cloth = new THREE.BoxGeometry(0.9, 0.52, 0.02);
  cloth.translate(0.45, -0.28, 0);
  return mergeParts([bar, cloth]);
}

/** 船桨 anchored at the oarlock: shaft, blade and handle along +X. */
function oarGeometry(): THREE.BufferGeometry {
  const shaft = new THREE.CylinderGeometry(0.018, 0.022, 0.96, 5);
  shaft.rotateZ(-Math.PI / 2);
  shaft.translate(0.48, 0, 0);
  const blade = new THREE.BoxGeometry(0.24, 0.02, 0.13);
  blade.translate(0.86, 0, 0);
  const handle = new THREE.BoxGeometry(0.16, 0.035, 0.035);
  handle.translate(0.05, 0, 0);
  return mergeParts([shaft, blade, handle]);
}

/** 船工: hemp robe, shoulders, head and a 斗笠. One unit tall, base at y = 0. */
function crewGeometry(): THREE.BufferGeometry {
  const robe = new THREE.CylinderGeometry(0.13, 0.2, 0.7, 6);
  robe.translate(0, 0.35, 0);
  const shoulders = new THREE.CylinderGeometry(0.09, 0.14, 0.24, 6);
  shoulders.translate(0, 0.79, 0);
  const head = new THREE.SphereGeometry(0.1, 8, 6);
  head.translate(0, 0.95, 0);
  const hat = new THREE.ConeGeometry(0.23, 0.1, 8);
  hat.translate(0, 1.02, 0);
  return mergeParts([robe, shoulders, head, hat]);
}

/** 货箱: crate with a raised lid plank; base at y = 0 so it sits on the deck. */
function cargoGeometry(): THREE.BufferGeometry {
  const crate = new THREE.BoxGeometry(1, 1, 1);
  crate.translate(0, 0.5, 0);
  const lid = new THREE.BoxGeometry(1.06, 0.07, 1.06);
  lid.translate(0, 1, 0);
  return mergeParts([crate, lid]);
}

/**
 * Seven part meshes make seven draw calls: hull, cabin, mast, flag, oars, crew
 * and cargo. Geometry and material are module level, so only the per-mesh
 * instance buffers belong to a BoatBatches instance.
 */
export const BOAT_PARTS: readonly BoatPartSpec[] = [
  { id: "hull", geometry: hullGeometry(), instancesPerBoat: 1, colorSlot: "hull" },
  { id: "cabin", geometry: cabinGeometry(), instancesPerBoat: 1, colorSlot: "cabin" },
  { id: "mast", geometry: mastGeometry(), instancesPerBoat: 1, colorSlot: "mast" },
  { id: "flag", geometry: flagGeometry(), instancesPerBoat: 1, colorSlot: "flag" },
  { id: "oars", geometry: oarGeometry(), instancesPerBoat: 4, colorSlot: "mast" },
  { id: "crew", geometry: crewGeometry(), instancesPerBoat: 6, colorSlot: "crew" },
  { id: "cargo", geometry: cargoGeometry(), instancesPerBoat: 8, colorSlot: "cargo" },
];
