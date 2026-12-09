import * as THREE from "three";

/**
 * Shadow sampling is the whole shadow cost in this scene: the depth pass is cheap
 * and the number of casters does not move the frame time at all (measured: 55
 * casters on vs off = 40.3 vs 40.25 ms). What costs is the per-fragment lookup,
 * and the receivers here are whole-town batches (200 m bounding radius), so
 * near/far has to be decided per fragment instead of per object.
 *
 * `value` is a distance in metres; 0 (or less) means "no range", i.e. the plain
 * three behaviour. All patched materials share this one object, so updating it
 * once per frame re-ranges the whole town without touching a single program.
 */
export const SHADOW_RANGE = { value: 0 };

const DECLARATION = [
  "uniform float uShadowRange;",
  "bool shadowInRange( vec3 viewPosition ) {",
  "  return uShadowRange <= 0.0 || length( viewPosition ) < uShadowRange;",
  "}",
  "",
].join("\n");

const NEEDLE =
  "( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ],";
const REPLACEMENT =
  "( directLight.visible && receiveShadow && shadowInRange( vViewPosition ) ) ? getShadow( directionalShadowMap[ i ],";

/**
 * onBeforeCompile sees the shader *before* three resolves #include directives, so
 * the needle only exists inside the chunk. The chunk text is read once (CSM may
 * have rewritten it already, and this keeps that rewrite) and substituted for the
 * include itself.
 */
let patchedChunk: string | null = null;
function lightsChunkWithRange(): string {
  if (patchedChunk) return patchedChunk;
  const source = THREE.ShaderChunk.lights_fragment_begin;
  patchedChunk = source.includes(NEEDLE) ? source.replace(NEEDLE, REPLACEMENT) : source;
  return patchedChunk;
}

const patched = new WeakSet<THREE.Material>();

/**
 * Adds the distance gate to a lit material. Cheap to call twice: the weak set
 * keeps one patch per material, and the existing onBeforeCompile (wall patina,
 * snow sheen, water) is chained, never replaced.
 */
export function applyShadowRange<T extends THREE.Material>(material: T): T {
  if (patched.has(material)) return material;
  const withHook = material as T & { onBeforeCompile: (shader: THREE.WebGLProgramParametersWithUniforms, renderer: THREE.WebGLRenderer) => void; customProgramCacheKey: () => string; };
  const previousHook = withHook.onBeforeCompile.bind(material);
  const previousKey = withHook.customProgramCacheKey.bind(material);
  withHook.onBeforeCompile = (shader, renderer) => {
    previousHook(shader, renderer);
    shader.uniforms.uShadowRange = SHADOW_RANGE;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\n" + DECLARATION)
      .replace("#include <lights_fragment_begin>", lightsChunkWithRange());
  };
  withHook.customProgramCacheKey = () => previousKey() + "-shadow-range-v1";
  material.needsUpdate = true;
  patched.add(material);
  return material;
}

/**
 * Default cut-off. The diorama camera sits ~200 m from the town, so the number is
 * a fraction of *that* distance: 220 m keeps the foreground streets and roofs
 * shadowed and drops only the hazy back half, where a 33 cm shadow texel is
 * invisible anyway. Measured at 1600×900: 39.9 ms (range 0) vs 37.0 ms.
 */
export const DEFAULT_SHADOW_RANGE = 220;

/** `?shadowRange=<metres>`; `0` restores full-range shadow sampling. */
export function readShadowRange(search: string = window.location.search): number {
  const raw = new URLSearchParams(search).get("shadowRange");
  if (raw === null) return DEFAULT_SHADOW_RANGE;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : 0;
}