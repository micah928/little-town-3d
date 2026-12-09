import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { GPUComputationRenderer } from "three/examples/jsm/misc/GPUComputationRenderer.js";
import type { RiverSystem } from "../../world/types";
import { RIVER_WATER_Y } from "../town/river-ribbon";
import { daylightSignal } from "../environment/daylight-signal";
import { useQualityTier } from "../quality-runtime";
import { useSimulationStore } from "../store/useSimulationStore";
import { buildRiverField } from "./river-field";

/** One texel per flake: 256 x 256 = 65,536. */
const SIZE = 256;
const FOAM_COUNT = SIZE * SIZE;
/** Metres per second the surface travels; the river data has no per-reach speed yet. */
const FLOW_SPEED = 0.42;
/** Foam decays back to the ambient speckle at this rate (1/s). */
const FOAM_DECAY = 1.7;
const WAKE_SLOTS = 6;
const WAKE_SAMPLE_SECONDS = 0.5;
const FOAM_ALPHA = 0.62;
const FOAM_DAY_TINT = new THREE.Color("#dbeaf2");
const FOAM_NIGHT_TINT = new THREE.Color("#5f7791");
const FOAM_TOGGLE =
  typeof window !== "undefined" && new URLSearchParams(window.location.search).get("foamToggle") === "1";

/** State texel = (arc along the bank, lateral across it, foam, per-flake phase). */
// GPUComputationRenderer declares the dependency sampler itself, so
// `textureState` must not be declared here.
const COMPUTE_SHADER = `
uniform sampler2D uCenter;
uniform float uRingCount;
uniform float uHalfWidth;
uniform float uLength;
uniform float uFlowSpeed;
uniform float uDt;
uniform float uDecay;
uniform vec4 uWake[6];

// The nearest ring is enough to place a flake for the wake test; the render
// side does the interpolated lookup that the eye can actually see.
vec2 worldOf(float arc, float lateral) {
  float idx = clamp(floor(arc * (uRingCount - 1.0)), 0.0, uRingCount - 1.0);
  vec4 c = texture2D(uCenter, vec2((idx + 0.5) / uRingCount, 0.5));
  float across = lateral * uHalfWidth;
  return vec2(c.x + c.z * across, c.y + c.w * across);
}

void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  vec4 state = texture2D(textureState, uv);
  float arc = fract(state.x + uDt * uFlowSpeed / uLength);
  float lateral = state.y;
  // Decay back to a per-flake ambient speckle instead of to zero: a sheet that
  // fades to nothing between boats reads as a bug, not as calm water.
  float ambient = 0.10 + 0.26 * fract(state.w * 13.7);
  float foam = max(state.z * exp(-uDt * uDecay), ambient);
  vec2 world = worldOf(arc, lateral);

  for (int i = 0; i < 6; i++) {
    vec4 wake = uWake[i];
    float strength = length(wake.zw);
    if (strength < 0.01) continue;
    vec2 delta = world - wake.xy;
    float halo = exp(-dot(delta, delta) / 26.0);
    if (halo < 0.01) continue;
    // Flakes are shoved aside by the hull and whipped into fresh foam.
    vec2 push = normalize(delta + vec2(0.0001, 0.0001)) * halo * strength;
    lateral += push.y * uDt * 3.2;
    foam = max(foam, halo * strength * 1.35);
  }

  lateral = clamp(lateral, -1.0, 1.0);
  gl_FragColor = vec4(arc, lateral, min(foam, 1.6), state.w);
}
`;

const VERTEX = `
uniform sampler2D uState;
uniform sampler2D uCenter;
uniform float uHalfWidth;
uniform float uRingCount;
uniform float uSize;
uniform float uScale;
uniform float uAlpha;
uniform float uMaxPx;
attribute vec3 aSeed;
varying float vAlpha;

// Float textures cannot be filtered in WebGL2 without an extension, so the
// interpolation between neighbouring rings happens here.
vec4 ringAt(sampler2D map, float arc) {
  float pos = arc * (uRingCount - 1.0);
  float i0 = floor(pos);
  float f = pos - i0;
  vec4 a = texture2D(map, vec2((i0 + 0.5) / uRingCount, 0.5));
  vec4 b = texture2D(map, vec2((min(i0 + 1.0, uRingCount - 1.0) + 0.5) / uRingCount, 0.5));
  return mix(a, b, f);
}

void main() {
  vec4 state = texture2D(uState, aSeed.xy);
  float arc = state.x;
  float lateral = state.y;
  float foam = state.z;
  vec4 center = ringAt(uCenter, arc);
  float across = lateral * uHalfWidth;
  vec3 world = vec3(center.x + center.z * across, -0.240, center.y + center.w * across);
  world.y += 0.04 + 0.035 * sin(arc * 240.0 + state.w * 9.0);
  vec4 mv = modelViewMatrix * vec4(world, 1.0);
  float depth = max(0.1, -mv.z);
  gl_Position = projectionMatrix * mv;
  float flake = uSize * (0.6 + 0.5 * state.w);
  gl_PointSize = clamp(flake * uScale / depth, 1.0, uMaxPx);
  // The diorama is read from 40-400 m, so the distance fade has to live out
  // there: a 60-150 m fade erased the whole sheet at the default camera.
  float bank = 1.0 - smoothstep(0.72, 1.0, abs(lateral));
  float far = 1.0 - smoothstep(160.0, 420.0, depth);
  vAlpha = uAlpha * bank * far * (0.16 + 0.84 * clamp(foam, 0.0, 1.4)) * (0.5 + 0.5 * state.w);
}
`;

const FRAGMENT = `
uniform vec3 uTint;
varying float vAlpha;

void main() {
  vec2 p = gl_PointCoord - 0.5;
  float squared = dot(p, p);
  if (squared > 0.25) discard;
  float soft = 1.0 - smoothstep(0.06, 0.25, squared);
  gl_FragColor = vec4(uTint, vAlpha * soft);
}
`;

export function GPGPURiver({ river }: { river: RiverSystem }) {
  const { size, camera, gl } = useThree();
  const field = useMemo(() => buildRiverField(river), [river]);
  const wakes = useMemo(() => Array.from({ length: WAKE_SLOTS }, () => new THREE.Vector4()), []);

  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const seed = new Float32Array(FOAM_COUNT * 3);
    const position = new Float32Array(FOAM_COUNT * 3);
    for (let i = 0; i < FOAM_COUNT; i++) {
      const u = ((i % SIZE) + 0.5) / SIZE;
      const v = (Math.floor(i / SIZE) + 0.5) / SIZE;
      let random = (i * 1_664_525 + 1_013_904_223) >>> 0;
      random = (random * 1_664_525 + 1_013_904_223) >>> 0;
      seed[i * 3] = u;
      seed[i * 3 + 1] = v;
      seed[i * 3 + 2] = random / 4_294_967_296;
      // `position` only exists so three can size the draw and build a sphere.
      position[i * 3] = u * 400 - 200;
      position[i * 3 + 1] = RIVER_WATER_Y;
      position[i * 3 + 2] = v * 40 - 20;
    }
    geo.setAttribute("position", new THREE.BufferAttribute(position, 3));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 3));
    return geo;
  }, []);

  const rig = useMemo(() => {
    const gpu = new GPUComputationRenderer(SIZE, SIZE, gl);
    const initial = gpu.createTexture();
    const data = initial.image.data as Float32Array;
    let random = 20_260_208;
    const next = () => {
      random = (random * 1_664_525 + 1_013_904_223) >>> 0;
      return random / 4_294_967_296;
    };
    for (let i = 0; i < FOAM_COUNT; i++) {
      data[i * 4] = next();
      data[i * 4 + 1] = next() * 2 - 1;
      data[i * 4 + 2] = 0.2 + next() * 0.5;
      data[i * 4 + 3] = next();
    }
    const stateVar = gpu.addVariable("textureState", COMPUTE_SHADER, initial);
    gpu.setVariableDependencies(stateVar, [stateVar]);
    stateVar.material.uniforms.uCenter = { value: field.center };
    stateVar.material.uniforms.uRingCount = { value: field.count };
    stateVar.material.uniforms.uHalfWidth = { value: field.halfWidth };
    stateVar.material.uniforms.uLength = { value: field.length };
    stateVar.material.uniforms.uFlowSpeed = { value: FLOW_SPEED };
    stateVar.material.uniforms.uDt = { value: 0.016 };
    stateVar.material.uniforms.uDecay = { value: FOAM_DECAY };
    stateVar.material.uniforms.uWake = { value: wakes };
    const error = gpu.init();
    if (error) {
      console.warn("foam: GPU computation unavailable, river foam disabled", error);
      gpu.dispose();
      return null;
    }
    return { gpu, stateVar };
  }, [gl, field, wakes]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uState: { value: null as THREE.Texture | null },
          uCenter: { value: field.center },
          uHalfWidth: { value: field.halfWidth },
          uRingCount: { value: field.count },
          uSize: { value: 0.34 },
          uScale: { value: 1 },
          uAlpha: { value: FOAM_ALPHA },
          uMaxPx: { value: 6 },
          uTint: { value: FOAM_DAY_TINT.clone() },
        },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
      }),
    [field]
  );
  const points = useRef<THREE.Points>(null);
  const wakeSample = useRef(0);

  useEffect(() => {
    material.uniforms.uScale.value =
      (size.height * 0.5) / Math.tan(((camera as THREE.PerspectiveCamera).fov * Math.PI) / 360);
  }, [camera, material, size.height]);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
      field.dispose();
      rig?.gpu.dispose();
    },
    [field, geometry, material, rig]
  );

  const tier = useQualityTier();

  useFrame((_state, delta) => {
    if (!rig) return;
    // The low tier drops the foam outright: it is the cheapest thing to lose and
    // the river still reads as water with the reflections and ripples left.
    if (tier === "low") {
      if (points.current) points.current.visible = false;
      return;
    }
    if (points.current) points.current.visible = true;
    if (FOAM_TOGGLE && points.current) {
      points.current.visible = (window as unknown as { __ltFoam?: boolean }).__ltFoam !== false;
    }
    const uniforms = rig.stateVar.material.uniforms;
    uniforms.uDt.value = Math.min(delta, 0.05);
    wakeSample.current += delta;
    if (wakeSample.current >= WAKE_SAMPLE_SECONDS) {
      wakeSample.current = 0;
      const engine = useSimulationStore.getState().simulation?.engine;
      let slot = 0;
      if (engine) {
        for (const boat of engine.boatTransforms()) {
          if (slot >= WAKE_SLOTS) break;
          if (boat.speed < 0.05) continue;
          const strength = Math.min(1, 0.24 + boat.speed / 2);
          const dx = Math.sin(boat.heading);
          const dz = Math.cos(boat.heading);
          wakes[slot]!.set(boat.position.x - dx * 2.2, boat.position.z - dz * 2.2, dx * strength, dz * strength);
          slot += 1;
        }
      }
      for (let index = slot; index < WAKE_SLOTS; index += 1) wakes[index]!.set(0, 0, 0, 0);
    }
    rig.gpu.compute();
    material.uniforms.uState.value = rig.gpu.getCurrentRenderTarget(rig.stateVar).texture;
    const day = daylightSignal.value;
    (material.uniforms.uTint.value as THREE.Color).copy(FOAM_NIGHT_TINT).lerp(FOAM_DAY_TINT, day);
    material.uniforms.uAlpha.value = FOAM_ALPHA * (0.35 + 0.65 * day);
  });

  if (!rig) return null;
  return <points ref={points} geometry={geometry} material={material} frustumCulled={false} />;
}
