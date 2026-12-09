import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

/** Flake budget. Ten times the instanced sheet, and still one draw call. */
const FLAKE_COUNT = 100_000;
/**
 * The volume that travels with the camera. It is much larger than the instanced
 * sheet on purpose: 100k flakes in a 62 m box would be a whiteout, so the budget
 * buys depth instead of density.
 */
const BOX = 140;
const HEIGHT = 55;
/** The sheet hangs ahead of the camera, not at its feet. */
const REACH = 30;
/** Flakes are small and faint; 100k of them add up to a sheet, not a wall. */
const FLAKE_MIN_SIZE = 0.07;
const FLAKE_MAX_SIZE = 0.07 + 0.07;
const FLAKE_ALPHA = 0.55;
/** A near flake must not swell into a screen-filling disc. */
const MAX_POINT_PX = 11;
/** Same bearing as the instanced sheet, so a switch does not move the wind. */
const WIND_X = 0.55;
const WIND_Z = 0.24;

/**
 * A flake's whole life is `mod(startY - time * speed, height)`: no per-flake
 * CPU work, no matrix writes, one uniform update per frame. The drift is a pair
 * of sines so the fall is not a straight column, and the box wraps around the
 * camera so the camera can fly through without the sheet running out.
 */
const VERTEX = `
uniform float uTime;
uniform vec3 uCenter;
uniform float uBox;
uniform float uHeight;
uniform vec2 uWind;
uniform float uScale;
uniform float uOpacity;
uniform float uMaxSize;
attribute vec3 aMotion; // fall speed, world size, sway phase
varying float vAlpha;

void main() {
  float halfBox = uBox * 0.5;
  float fall = mod(position.y - uTime * aMotion.x, uHeight);
  vec2 drift = uWind * uTime;
  vec2 sway = vec2(sin(uTime * 0.7 + aMotion.z) * 0.6, cos(uTime * 0.55 + aMotion.z * 1.3) * 0.45);
  vec2 raw = vec2(position.x, position.z) + drift + sway;
  vec2 wrapped = mod(raw + halfBox, uBox) - halfBox;
  vec3 world = vec3(uCenter.x + wrapped.x, uCenter.y + fall - uHeight * 0.5, uCenter.z + wrapped.y);
  vec4 view = viewMatrix * vec4(world, 1.0);
  gl_Position = projectionMatrix * view;
  float distance = max(0.001, -view.z);
  gl_PointSize = clamp(aMotion.y * uScale / distance, 1.0, uMaxSize);
  // Fade at the box wall and right in front of the lens: both are places where a
  // flake would otherwise pop into existence at full size.
  float edge = 1.0 - smoothstep(halfBox * 0.6, halfBox, max(abs(wrapped.x), abs(wrapped.y)));
  float near = smoothstep(1.2, 5.0, distance);
  float far = 1.0 - smoothstep(halfBox * 0.55, halfBox * 0.95, distance);
  vAlpha = uOpacity * edge * near * far;
}
`;

const FRAGMENT = `
uniform vec3 uColor;
varying float vAlpha;

void main() {
  // Soft round flake drawn from the point coordinate: no texture, no atlas.
  vec2 offset = gl_PointCoord - 0.5;
  float squared = dot(offset, offset);
  if (squared > 0.25) discard;
  float soft = smoothstep(0.25, 0.02, squared);
  gl_FragColor = vec4(uColor, vAlpha * soft);
}
`;

interface SnowDrive {
  level: number;
  wind: number;
}

/**
 * GPU snow sheet. WeatherRig owns the weather decision and writes it into
 * `drive`; this component only turns that number into pixels.
 */
/** ?snowToggle=1 exposes window.__ltSnow for the same-page frame-time A/B. */
const snowToggle = new URLSearchParams(window.location.search).get("snowToggle") === "1";

export function GPUSnow({ drive }: { drive: React.MutableRefObject<SnowDrive> }) {
  const size = useThree((state) => state.size);
  const gl = useThree((state) => state.gl);
  const camera = useThree((state) => state.camera);
  const clock = useRef(0);

  const geometry = useMemo(() => {
    const positions = new Float32Array(FLAKE_COUNT * 3);
    const motion = new Float32Array(FLAKE_COUNT * 3);
    // Fixed lattice jitter, not Math.random: the same minute must look the same.
    let noise = 0.61;
    const next = (): number => {
      noise = (noise * 9301 + 49297) % 233280;
      return noise / 233280;
    };
    for (let index = 0; index < FLAKE_COUNT; index += 1) {
      const offset = index * 3;
      positions[offset] = (next() - 0.5) * BOX;
      positions[offset + 1] = next() * HEIGHT;
      positions[offset + 2] = (next() - 0.5) * BOX;
      motion[offset] = 1.1 + next() * 1.2;
      motion[offset + 1] = FLAKE_MIN_SIZE + next() * (FLAKE_MAX_SIZE - FLAKE_MIN_SIZE);
      motion[offset + 2] = next() * Math.PI * 2;
    }
    const buffer = new THREE.BufferGeometry();
    buffer.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    buffer.setAttribute("aMotion", new THREE.BufferAttribute(motion, 3));
    return buffer;
  }, []);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uCenter: { value: new THREE.Vector3() },
          uBox: { value: BOX },
          uHeight: { value: HEIGHT },
          uWind: { value: new THREE.Vector2() },
          uScale: { value: 500 },
          uOpacity: { value: 0 },
          uMaxSize: { value: MAX_POINT_PX },
          uColor: { value: new THREE.Color("#ffffff") },
        },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
      }),
    [],
  );

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  // Point size is in pixels, so the world-to-pixel factor follows the viewport:
  // half the drawing-buffer height over tan(fov/2) puts a metre at one metre.
  useEffect(() => {
    const fov = (camera as THREE.PerspectiveCamera).fov ?? 45;
    const height = gl.domElement.height || size.height;
    material.uniforms.uScale.value = height * 0.5 / Math.tan((fov * Math.PI) / 360);
  }, [camera, gl, material, size.height, size.width]);

  const forward = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, delta) => {
    // ?snowToggle=1 lets the same page switch the sheet off, so an A/B of 100k
    // flakes against none does not pay for two page loads of startup noise.
    const live = !snowToggle || (window as unknown as { __ltSnow?: boolean }).__ltSnow !== false;
    const level = live ? drive.current.level : 0;
    const visible = level > 0.001;
    geometry.setDrawRange(0, visible ? Math.round(FLAKE_COUNT * Math.min(1, level)) : 0);
    if (!visible) return;
    clock.current += Math.min(0.25, delta);
    material.uniforms.uTime.value = clock.current;
    material.uniforms.uOpacity.value = level * FLAKE_ALPHA;
    material.uniforms.uWind.value.set(drive.current.wind * WIND_X, drive.current.wind * WIND_Z);
    camera.getWorldDirection(forward);
    material.uniforms.uCenter.value.set(
      camera.position.x + forward.x * REACH,
      camera.position.y + forward.y * REACH + 2,
      camera.position.z + forward.z * REACH,
    );
  });

  return (
    <points
      geometry={geometry}
      material={material}
      frustumCulled={false}
      renderOrder={2}
    />
  );
}