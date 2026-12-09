/**
 * The visible river. Height and slope both come from the GLSL twin of
 * sampleWaterHeight()/sampleWaterGradient(), the exact functions the barge floats
 * on, so the hull can never sit in a wave the picture does not show. The mesh is
 * too coarse (0.53 x 0.36 m) to resolve 1-3 m wind chop, so the normal is taken
 * from the analytic gradient per fragment instead of finite differences.
 */

import * as THREE from "three";
import { BRIDGEHEAD_LAYOUT } from "../../simulation/bridgehead-physics/bridgehead-config";
import type { BridgeheadLayout } from "../../simulation/bridgehead-physics/bridgehead-config";
import { buildWaterFieldGlsl } from "../../simulation/bridgehead-physics/wave-field";
import type { WaterFieldState } from "../../simulation/bridgehead-physics/wave-field";

const UNIFORM_DECLARATIONS = [
  "uniform vec2 uFlowDir;",
  "uniform float uFlowSpeed;",
  "uniform float uTime;",
  "uniform float uWaterLevel;",
  "uniform vec2 uWindDir;",
  "uniform float uWindStrength;",
].join("\n");

const VERTEX = [
  UNIFORM_DECLARATIONS,
  "varying vec3 vWorldPosition;",
  "",
  buildWaterFieldGlsl(),
  "",
  "void main() {",
  "  vec2 xz = position.xz;",
  "  float h = bridgeheadWaterHeight(xz);",
  "  vec3 displaced = vec3(position.x, h, position.z);",
  "  vec4 world = modelMatrix * vec4(displaced, 1.0);",
  "  vWorldPosition = world.xyz;",
  "  gl_Position = projectionMatrix * viewMatrix * world;",
  "}",
].join("\n");

const FRAGMENT = [
  UNIFORM_DECLARATIONS,
  "uniform vec3 uDeepColor;",
  "uniform vec3 uShallowColor;",
  "uniform vec3 uSkyColor;",
  "uniform vec3 uSunColor;",
  "uniform vec3 uSunDirection;",
  "varying vec3 vWorldPosition;",
  "",
  buildWaterFieldGlsl(),
  "",
  "void main() {",
  "  vec2 gradient = bridgeheadWaterGradient(vWorldPosition.xz);",
  "  float slope = clamp(length(gradient) * 3.0, 0.0, 1.0);",
  "  vec3 N = normalize(vec3(-gradient.x, 1.0, -gradient.y));",
  "  vec3 V = normalize(cameraPosition - vWorldPosition);",
  "  float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);",
  "  vec2 flow = normalize(uFlowDir);",
  "  float along = dot(vWorldPosition.xz, flow);",
  "  float across = dot(vWorldPosition.xz, vec2(-flow.y, flow.x));",
  "  float band = 0.5 + 0.5 * sin(along * 2.4 - uTime * 2.4 * uFlowSpeed + sin(across * 1.7) * 1.2);",
  "  float ripple = 0.5 + 0.5 * sin(along * 6.5 - uTime * 6.5 * uFlowSpeed * 1.5 + across * 0.9);",
  "  float foam = smoothstep(0.86, 1.0, band * 0.65 + ripple * 0.35);",
  "  vec3 base = mix(uDeepColor, uShallowColor, clamp(0.24 + 0.2 * band + 0.55 * slope, 0.0, 1.0));",
  "  vec3 colour = mix(base, uSkyColor, clamp(fresnel * 0.9 + 0.08, 0.0, 1.0));",
  "  vec3 reflected = normalize(reflect(-uSunDirection, N));",
  "  float spec = pow(max(dot(reflected, V), 0.0), 80.0) * (0.7 + 2.6 * uWindStrength);",
  "  colour += uSunColor * (spec + slope * 0.28);",
  "  colour += vec3(foam) * 0.26;",
  "  gl_FragColor = vec4(colour, 1.0);",
  "}",
].join("\n");

export class WaterSurface {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  constructor(layout: BridgeheadLayout = BRIDGEHEAD_LAYOUT) {
    const width = layout.groundHalfX * 2;
    const depth = layout.riverMaxZ - layout.groundMaxZ;
    const geometry = new THREE.PlaneGeometry(width, depth, 150, 84);
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, 0, (layout.groundMaxZ + layout.riverMaxZ) / 2);
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: {
        uFlowDir: { value: new THREE.Vector2(1, 0) },
        uFlowSpeed: { value: 0.42 },
        uTime: { value: 0 },
        uWaterLevel: { value: layout.waterLevelY },
        uWindDir: { value: new THREE.Vector2(0.72, 0.69) },
        uWindStrength: { value: 0 },
        uDeepColor: { value: new THREE.Color("#26454f") },
        uShallowColor: { value: new THREE.Color("#4f7d84") },
        uSkyColor: { value: new THREE.Color("#b9d3e2") },
        uSunColor: { value: new THREE.Color("#fff2d6") },
        uSunDirection: { value: new THREE.Vector3(0.42, 0.78, 0.46).normalize() },
      },
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = "bridgehead-water";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  /** Copies the field into uniforms; no allocation, safe to call every frame. */
  update(state: WaterFieldState): void {
    const uniforms = this.mesh.material.uniforms;
    uniforms.uFlowDir.value.set(state.flowDirX, state.flowDirZ);
    uniforms.uFlowSpeed.value = state.flowSpeed;
    uniforms.uTime.value = state.time;
    uniforms.uWaterLevel.value = state.levelY;
    uniforms.uWindDir.value.set(state.windDirX, state.windDirZ);
    // The JS twin treats a disabled wind as zero amplitude; mirror that here.
    uniforms.uWindStrength.value = state.windEnabled ? state.windStrength : 0;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
