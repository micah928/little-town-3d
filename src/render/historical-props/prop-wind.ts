import * as THREE from "three";
import type { PropKind } from "../../world/types";

/**
 * Wind for the merged historical props. Every number here is a pure function of
 * the weather sample and the prop position, so the batch builder can bake a
 * per-vertex weight and the vertex shader stays a handful of ALU ops.
 *
 * The baked attribute is vec2(weight, phase seed): weight in [0, 1] is the
 * sway share of that vertex, the seed is the prop origin in radians.
 */

/**
 * Peak horizontal sway in metres at weight 1. 0.12 x the narrowest tree crown
 * (willow lobe, 1.15 m), so no crown can exceed the 0.12 x radius cap.
 */
export const WIND_SWAY_METRES = 0.138;
/** Cross-wind flutter as a fraction of the main sway; the pair is normalised. */
const WIND_FLUTTER = 0.3;
/** m/s that saturates the sway; heavy rain pins 2.4, natural peaks reach 6.5. */
const WIND_FULL_SPEED = 3;
/** Radians per second at calm and at a gale. */
const PHASE_RATE_CALM = 1.15;
const PHASE_RATE_GALE = 2.5;
/** Phase seed in radians per metre of ground, so neighbours never sway as one. */
const SEED_X = 0.37;
const SEED_Z = 0.53;

/**
 * Sway share per part, in propParts(kind) order. Only vegetation is listed;
 * everything else stays at 0. Shape is deliberately not a criterion: the
 * rockery and the river boulders reuse the canopy helper but are stone.
 * Trunks carry a quarter of the crown load, stalks less, flower heads least —
 * each capped so the crown top never passes 0.12 x its own radius.
 */
export const PROP_WIND_PART_WEIGHTS: Partial<Record<PropKind, readonly number[]>> = {
  tree: [0.25, 1, 1, 1, 1],
  bush: [0.5],
  "grass-tuft": [0.55, 0.45, 0.5],
  reed: [0.1, 0.25],
  willow: [0.25, 1, 1, 1, 1],
  pine: [0.25, 1, 1, 1],
  bamboo: [0.45, 0.45, 0.45, 0.45, 0.45],
  planter: [0, 0.3],
  "flower-bed": [0, 0.15, 0.12, 0.24, 0.24, 0.24],
};

export function propPartWeight(kind: PropKind, partIndex: number): number {
  const weights = PROP_WIND_PART_WEIGHTS[kind];
  const weight = weights?.[partIndex] ?? 0;
  return Number.isFinite(weight) && weight > 0 ? weight : 0;
}

/** Phase seed of one prop, from its world XZ so a whole batch desynchronises. */
export function propWindSeed(x: number, z: number): number {
  const px = Number.isFinite(x) ? x : 0;
  const pz = Number.isFinite(z) ? z : 0;
  const seed = px * SEED_X + pz * SEED_Z;
  return seed - Math.PI * 2 * Math.floor(seed / (Math.PI * 2));
}

/**
 * Squared height falloff from the prop base to the tallest part of its kind,
 * shared by every part so a pine cannot shear apart between cone tiers and the
 * trunk base stays pinned to the ground.
 */
export function propWindWeight(partWeight: number, localY: number, crownTop: number): number {
  if (!(partWeight > 0) || !(crownTop > 0)) return 0;
  const reach = (Number.isFinite(localY) ? localY : 0) / crownTop;
  const t = reach < 0 ? 0 : reach > 1 ? 1 : reach;
  return partWeight * t * t;
}

/** 0 at a dead calm, 1 at a gale; the curve keeps a breeze visible without a floor. */
export function windFactor(windStrength: number): number {
  const speed = Number.isFinite(windStrength) ? Math.max(0, windStrength) : 0;
  const t = Math.min(1, speed / WIND_FULL_SPEED);
  return t * t * (3 - 2 * t);
}

/** Metres of peak sway at weight 1; the shader multiplies this by the vertex weight. */
export function windAmplitude(factor: number): number {
  const clamped = Number.isFinite(factor) ? (factor < 0 ? 0 : factor > 1 ? 1 : factor) : 0;
  return WIND_SWAY_METRES * clamped;
}

export function windPhaseRate(factor: number): number {
  const clamped = Number.isFinite(factor) ? (factor < 0 ? 0 : factor > 1 ? 1 : factor) : 0;
  return PHASE_RATE_CALM + (PHASE_RATE_GALE - PHASE_RATE_CALM) * clamped;
}

/** Advances one shared phase by a frame; every batch reads the same scalar. */
export function advanceWindPhase(phase: number, seconds: number, factor: number): number {
  const step = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const from = Number.isFinite(phase) ? phase : 0;
  return from + step * windPhaseRate(factor);
}

/** CPU twin of the injected shader, so the sway cap is provable in a unit test. */
export function propWindOffset(
  seed: number,
  phase: number,
  weight: number,
  amplitude: number
): { x: number; z: number } {
  const sway = Math.sin(phase + seed) + WIND_FLUTTER * Math.sin(phase * 1.73 + seed * 1.31);
  const amount = (amplitude * weight * sway) / (1 + WIND_FLUTTER);
  return { x: amount * WIND_DIRECTION_X, z: amount * WIND_DIRECTION_Z };
}

/** Fallback heading when a legacy state carries no windDirection. */
export const WIND_DIRECTION_X = 0.82;
export const WIND_DIRECTION_Z = 0.5724;

/**
 * Geometry attribute the batch builder writes and the shader reads. One
 * constant for both sides: a renamed attribute binds to nothing, silently.
 */
export const PROP_WIND_ATTRIBUTE = "wind";

/** Uniform declarations appended to the standard vertex shader. */
export const PROP_WIND_VERTEX_HEAD = `
uniform float uWindPhase;
uniform float uWindAmplitude;
uniform vec2 uWindDir;
attribute vec2 ${PROP_WIND_ATTRIBUTE};
`;

/**
 * Displacement runs right after begin_vertex. Merged prop positions are already
 * world space and the batch mesh keeps an identity transform, so no matrix work
 * is needed and one shared phase drives every vertex; the per-vertex weight
 * carries the height falloff, so a frame costs no geometry upload.
 */
export const PROP_WIND_VERTEX_CHUNK = `#include <begin_vertex>
  float ltWindSway = sin(uWindPhase + ${PROP_WIND_ATTRIBUTE}.y) + ${WIND_FLUTTER.toFixed(2)} * sin(uWindPhase * 1.73 + ${PROP_WIND_ATTRIBUTE}.y * 1.31);
  transformed.xz += uWindDir * (uWindAmplitude * ${PROP_WIND_ATTRIBUTE}.x * ltWindSway / ${(1 + WIND_FLUTTER).toFixed(2)});
`;

export interface PropWindUniforms {
  phase: { value: number };
  amplitude: { value: number };
  direction: { value: THREE.Vector2 };
}

export function createPropWindUniforms(): PropWindUniforms {
  return {
    phase: { value: 0 },
    amplitude: { value: 0 },
    direction: { value: new THREE.Vector2(WIND_DIRECTION_X, WIND_DIRECTION_Z) },
  };
}

/**
 * Patches one batch material. The custom program cache key keeps this variant
 * out of the stock Lambert program, which would otherwise be reused verbatim
 * and drop both the attribute and the uniforms.
 */
export function applyPropWind(material: THREE.Material, uniforms: PropWindUniforms): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindPhase = uniforms.phase;
    shader.uniforms.uWindAmplitude = uniforms.amplitude;
    shader.uniforms.uWindDir = uniforms.direction;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>${PROP_WIND_VERTEX_HEAD}`)
      .replace("#include <begin_vertex>", PROP_WIND_VERTEX_CHUNK);
  };
  material.customProgramCacheKey = () => "prop-wind:v1";
}