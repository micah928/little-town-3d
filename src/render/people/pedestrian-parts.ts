import * as THREE from "three";
import type { CharacterPreset } from "../../simulation/pedestrians/pedestrian-types";
import { PEDESTRIAN_PRESETS, type PedestrianPresetStyle } from "./pedestrian-presets";

/** Adult rig key heights in metres. Preset multipliers scale the whole rig. */
export const PEDESTRIAN_RIG = {
  hemY: 0.72,
  sashY: 1.02,
  headY: 1.52,
  headwearY: 1.63,
  shoulderX: 0.3,
  shoulderY: 1.34,
  hipX: 0.082,
  hipY: 0.84,
} as const;

/** Past this camera distance a pedestrian is parked off-stage instead of posed. */
export const PEDESTRIAN_HIDE_DISTANCE = 340;

export type PedestrianPartId =
  | "body"
  | "sash"
  | "collar"
  | "head"
  | "headwear"
  | "arms"
  | "legs"
  | "shoes"
  | "burden";

export type PedestrianColorSlot =
  | "robe"
  | "sash"
  | "trim"
  | "trousers"
  | "shoes"
  | "skin"
  | "headwear"
  | "burden";

export interface PedestrianPartSpec {
  id: PedestrianPartId;
  geometry: THREE.BufferGeometry;
  /** Instances written per pedestrian: 1 for a single part, 2 for paired limbs. */
  instancesPerPerson: number;
  colorSlot: PedestrianColorSlot;
}

const RADIAL = 10;
const BURDEN_COLOR = "#8A6B45";

/** Concatenates position + normal of non-indexed copies; colours stay per part. */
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

/** 直裰: flared hem, drawn-in waist, sloping shoulder. */
function robeGeometry(): THREE.BufferGeometry {
  const profile = [
    new THREE.Vector2(0.3, 0),
    new THREE.Vector2(0.335, 0.06),
    new THREE.Vector2(0.27, 0.3),
    new THREE.Vector2(0.245, 0.42),
    new THREE.Vector2(0.255, 0.56),
    new THREE.Vector2(0.225, 0.68),
    new THREE.Vector2(0.175, 0.78),
  ];
  const geometry = new THREE.LatheGeometry(profile, RADIAL);
  geometry.scale(1, 1, 0.68);
  geometry.translate(0, PEDESTRIAN_RIG.hemY, 0);
  return geometry;
}

function sashGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(0.262, 0.268, 0.085, RADIAL);
  geometry.scale(1, 1, 0.7);
  geometry.translate(0, PEDESTRIAN_RIG.sashY, 0);
  return geometry;
}

/** 交领右衽: two crossed bands forming the V on the chest. */
function collarGeometry(): THREE.BufferGeometry {
  const band = (sign: number): THREE.BufferGeometry => {
    const geometry = new THREE.BoxGeometry(0.055, 0.19, 0.03);
    geometry.rotateZ(sign * 0.62);
    geometry.translate(sign * -0.045, 1.3, 0.152);
    return geometry;
  };
  return mergeParts([band(1), band(-1)]);
}

function headGeometry(): THREE.BufferGeometry {
  const skull = new THREE.SphereGeometry(0.125, 10, 7);
  skull.scale(0.92, 1.06, 0.96);
  const nose = new THREE.BoxGeometry(0.032, 0.038, 0.03);
  nose.translate(0, -0.012, 0.122);
  return mergeParts([skull, nose]);
}

/** Soft cap blank; presets reshape it into 幞头, 发髻 or 斗笠. */
function headwearGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(0.1, 0.12, 0.09, 8);
  geometry.translate(0, 0.045, 0);
  return geometry;
}

/** 宽袖: the sleeve flares from the shoulder to a wide opening. */
function armGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(0.075, 0.15, 0.5, 6);
  geometry.translate(0, -0.25, 0);
  return geometry;
}

/** Origin sits at the hip so the walk swing rotates around it. */
function legGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(0.072, 0.055, 0.84, 6);
  geometry.translate(0, -0.42, 0);
  return geometry;
}

/** 布鞋, also hip-anchored so it shares the leg matrix. */
function shoeGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(0.115, 0.075, 0.23);
  geometry.translate(0, -0.8025, 0.045);
  return geometry;
}

/** 扁担 plus two hanging baskets, behind the neck and over both shoulders. */
function burdenGeometry(): THREE.BufferGeometry {
  const pieces: THREE.BufferGeometry[] = [];
  const pole = new THREE.BoxGeometry(1.25, 0.05, 0.05);
  pole.translate(0, 1.42, -0.12);
  pieces.push(pole);
  for (const side of [-1, 1]) {
    const rope = new THREE.BoxGeometry(0.025, 0.24, 0.025);
    rope.translate(side * 0.52, 1.3, -0.12);
    pieces.push(rope);
    const basket = new THREE.CylinderGeometry(0.17, 0.14, 0.2, 8);
    basket.translate(side * 0.52, 1.08, -0.12);
    pieces.push(basket);
  }
  return mergeParts(pieces);
}

/**
 * One shared material for every part: instance colours carry the preset palette,
 * so the base colour must stay white or sRGB would multiply the tint twice.
 * DoubleSide keeps the open lathe hem and neck from showing through from above.
 */
export const PEDESTRIAN_MATERIAL = new THREE.MeshStandardMaterial({
  color: "#ffffff",
  roughness: 0.88,
  metalness: 0,
  side: THREE.DoubleSide,
});

export const PEDESTRIAN_PARTS: readonly PedestrianPartSpec[] = [
  { id: "body", geometry: robeGeometry(), instancesPerPerson: 1, colorSlot: "robe" },
  { id: "sash", geometry: sashGeometry(), instancesPerPerson: 1, colorSlot: "sash" },
  { id: "collar", geometry: collarGeometry(), instancesPerPerson: 1, colorSlot: "trim" },
  { id: "head", geometry: headGeometry(), instancesPerPerson: 1, colorSlot: "skin" },
  { id: "headwear", geometry: headwearGeometry(), instancesPerPerson: 1, colorSlot: "headwear" },
  { id: "arms", geometry: armGeometry(), instancesPerPerson: 2, colorSlot: "robe" },
  { id: "legs", geometry: legGeometry(), instancesPerPerson: 2, colorSlot: "trousers" },
  { id: "shoes", geometry: shoeGeometry(), instancesPerPerson: 2, colorSlot: "shoes" },
  { id: "burden", geometry: burdenGeometry(), instancesPerPerson: 1, colorSlot: "burden" },
];

function paletteOf(style: PedestrianPresetStyle): Record<PedestrianColorSlot, THREE.Color> {
  return {
    robe: new THREE.Color(style.robe),
    sash: new THREE.Color(style.sash),
    trim: new THREE.Color(style.trim),
    trousers: new THREE.Color(style.trousers),
    shoes: new THREE.Color(style.shoes),
    skin: new THREE.Color(style.skin),
    headwear: new THREE.Color(style.headwear === "bun" ? style.hair : style.headwearColor),
    burden: new THREE.Color(BURDEN_COLOR),
  };
}

export const PEDESTRIAN_COLORS: Record<CharacterPreset, Record<PedestrianColorSlot, THREE.Color>> = {
  resident: paletteOf(PEDESTRIAN_PRESETS.resident),
  merchant: paletteOf(PEDESTRIAN_PRESETS.merchant),
  assistant: paletteOf(PEDESTRIAN_PRESETS.assistant),
  carpenter: paletteOf(PEDESTRIAN_PRESETS.carpenter),
  boatman: paletteOf(PEDESTRIAN_PRESETS.boatman),
  porter: paletteOf(PEDESTRIAN_PRESETS.porter),
  child: paletteOf(PEDESTRIAN_PRESETS.child),
  elder: paletteOf(PEDESTRIAN_PRESETS.elder),
  scholar: paletteOf(PEDESTRIAN_PRESETS.scholar),
  monk: paletteOf(PEDESTRIAN_PRESETS.monk),
};
