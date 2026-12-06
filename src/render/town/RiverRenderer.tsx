import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { RiverSystem } from "../../world/types";
import type { Season } from "../../simulation/calendar/calendar-types";
import { NORTHERN_SONG_MATERIALS } from "../../data/styles/northern-song/material-config";
import { solarState } from "../environment/sky/solar";
import { dayOfYear, solarVector } from "../environment/sky/sky-direction";
import { useSimulationStore } from "../store/useSimulationStore";
import { buildRiverRibbon, riverRings, RIVER_WATER_Y } from "./river-ribbon";
import { PlanarReflection, planarReflectionEnabled } from "../water/planar-reflection";

/** Water-edge polygon, wound so the ground plate can cut it out. */
export function riverHolePolygon(river: RiverSystem): Array<{ x: number; z: number }> {
  const half = river.width / 2;
  const left: Array<{ x: number; z: number }> = [];
  const right: Array<{ x: number; z: number }> = [];
  for (const ring of riverRings(river)) {
    left.push({ x: ring.cx + ring.nx * half, z: ring.cz + ring.nz * half });
    right.push({ x: ring.cx - ring.nx * half, z: ring.cz - ring.nz * half });
  }
  return [...left, ...right.reverse()];
}

interface WaterSeason {
  color: string;
  roughness: number;
  metalness: number;
  flow: number;
  ripple: number;
  turbidity: number;
  opacity: number;
}

/** One palette for all four seasons; the mesh lerps instead of snapping. */
const WATER_SEASONS: Record<Season, WaterSeason> = {
  spring: { color: "#6F938B", roughness: 0.34, metalness: 0.05, flow: 1.0, ripple: 0.9, turbidity: 0.18, opacity: 0.84 },
  summer: { color: "#547F78", roughness: 0.3, metalness: 0.04, flow: 1.18, ripple: 0.75, turbidity: 0.3, opacity: 0.8 },
  autumn: { color: "#688482", roughness: 0.38, metalness: 0.06, flow: 0.86, ripple: 0.95, turbidity: 0.26, opacity: 0.86 },
  winter: { color: "#587887", roughness: 0.46, metalness: 0.08, flow: 0.5, ripple: 0.55, turbidity: 0.1, opacity: 0.9 },
};

const SEASON_COLORS: Record<Season, THREE.Color> = {
  spring: new THREE.Color(WATER_SEASONS.spring.color),
  summer: new THREE.Color(WATER_SEASONS.summer.color),
  autumn: new THREE.Color(WATER_SEASONS.autumn.color),
  winter: new THREE.Color(WATER_SEASONS.winter.color),
};

const MUD_TINT = new THREE.Color("#6B7258");
const WATER_PROGRAM_KEY = "river-water-flow-v3";
const WEATHER_SAMPLE_SECONDS = 0.25;
const WAKE_SLOTS = 6;
const WAKE_SAMPLE_SECONDS = 0.2;

/** Analytic waves in flow space: along the local tangent, never along world X. */
const RIPPLE_FRAGMENT = `
float t = uTime * uFlow;
float along = vRiverFlow.x;
float across = vRiverFlow.y;
vec2 dir = normalize(vRiverDir);
vec2 side = vec2(-dir.y, dir.x);
// Traffic moves along +arc, so the whole wave train drifts downstream.
float warp = 0.55 * sin(across * 0.42 + t * 0.31) + 0.35 * sin(along * 0.17 - t * 0.19);
float qa = along + warp;
float qc = across + 0.35 * sin(along * 0.11 + t * 0.23);
float s1 = sin(qa * 0.42 - t * 1.15 + qc * 0.13 + 1.7);
float s2 = sin(qa * 1.25 - t * 1.9 + qc * 0.52 + 4.2);
float s3 = sin(qa * 2.70 - t * 2.7 + qc * 1.05 + 2.1);
float s4 = sin(qa * 5.90 - t * 3.6 + qc * 1.90 + 5.3);
float c1 = cos(qa * 0.42 - t * 1.15 + qc * 0.13 + 1.7);
float c2 = cos(qa * 1.25 - t * 1.9 + qc * 0.52 + 4.2);
float c3 = cos(qa * 2.70 - t * 2.7 + qc * 1.05 + 2.1);
float c4 = cos(qa * 5.90 - t * 3.6 + qc * 1.90 + 5.3);
float dAlong = c1 * 0.42 * 0.30 + c2 * 1.25 * 0.12 + c3 * 2.70 * 0.05 + c4 * 5.90 * 0.02;
float dAcross = c1 * 0.13 * 0.30 + c2 * 0.52 * 0.12 + c3 * 1.05 * 0.05 + c4 * 1.90 * 0.02;
dAlong += cos(along * 7.0 + across * 2.0 - t * 5.0) * 0.055 * uRain;
dAcross += cos(across * 9.0 - along * 2.3 + t * 4.0) * 0.045 * uRain;
float gust = 0.62 + 0.38 * sin(t * 0.33 + along * 0.021 + across * 0.017);
vec2 slope = dir * dAlong + side * dAcross;
// Wakes are sampled from live boat transforms, never rebuilt as geometry.
vec2 wake = vec2(0.0);
for (int i = 0; i < 6; i++) {
  vec4 boat = uWake[i];
  float strength = length(boat.zw);
  if (strength > 0.02) {
    vec2 forward = boat.zw / strength;
    vec2 rel = vRiverWorld.xz - boat.xy;
    float behind = -dot(rel, forward);
    float lateral = dot(rel, vec2(-forward.y, forward.x));
    if (behind > -2.0 && behind < 16.0) {
      float alongFade = smoothstep(-1.5, 2.0, behind) * (1.0 - smoothstep(8.0, 16.0, behind));
      float widthFade = 1.0 - smoothstep(2.0, 7.0, abs(lateral));
      float v = abs(lateral) - behind * 0.34;
      float crest = exp(-v * v * 0.5);
      float ripple = sin(behind * 1.35 + abs(lateral) * 1.8 - uTime * uFlow * 2.4) * 0.5 + 0.5;
      wake += forward * (crest * 0.7 + crest * ripple * 0.3) * alongFade * widthFade * strength;
      float sideBand = exp(-pow(abs(lateral) - 1.2, 2.0) * 1.1);
      wake += vec2(-forward.y, forward.x) * sin(behind * 2.1 - uTime * uFlow * 2.8) * sideBand * alongFade * widthFade * strength * 0.28;
    }
  }
}
slope += wake * 0.36;
vec3 riverN = normalize(vec3(-slope.x * 0.55 * uRipple * gust * (1.0 - uIce * 0.75), 1.0, -slope.y * 0.55 * uRipple * gust * (1.0 - uIce * 0.75)));
normal = normalize((viewMatrix * vec4(riverN, 0.0)).xyz);
`;

function rainStrength(type: string | undefined): number {
  if (type === "light-rain") return 0.35;
  if (type === "moderate-rain") return 0.65;
  if (type === "heavy-rain") return 1;
  return 0;
}


export function RiverRenderer({ river }: { river: RiverSystem }) {
  const planarEnabled = useMemo(() => planarReflectionEnabled(), []);
  const planar = useMemo(() => (planarEnabled ? new PlanarReflection(RIVER_WATER_Y) : null), [planarEnabled]);
  const { gl, scene, camera, size } = useThree();
  const waterMesh = useRef<THREE.Mesh>(null);
  const ribbon = useMemo(() => buildRiverRibbon(river), [river]);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uFlow: { value: WATER_SEASONS.spring.flow },
      uRipple: { value: WATER_SEASONS.spring.ripple },
      uRain: { value: 0 },
      uHalfWidth: { value: river.width / 2 },
      uWake: { value: Array.from({ length: WAKE_SLOTS }, () => new THREE.Vector4()) },
      uSkyColor: { value: new THREE.Color("#e6d8b8") },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color("#fff4dc") },
      uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
      uMoonColor: { value: new THREE.Color("#dfe8f2") },
      uDaylight: { value: 1 },
      uNight: { value: 0 },
      uDusk: { value: 0 },
      uIce: { value: 0 },
      uIceShore: { value: 0 },
      uIceCenter: { value: 0 },
      uReflectionMap: { value: null as THREE.Texture | null },
      uReflectMatrix: { value: new THREE.Matrix4() },
      uReflectStrength: { value: 0 },
    }),
    []
  );
  useEffect(() => {
    if (planar) planar.setSize(size.width, size.height);
  }, [planar, size.width, size.height]);

  useEffect(() => {
    if (!planar) return;
    uniforms.uReflectionMap.value = planar.texture;
    uniforms.uReflectMatrix.value = planar.textureMatrix;
    return () => {
      planar.dispose();
    };
  }, [planar, uniforms]);

  const waterMaterial = useMemo(() => {
    const material = new THREE.MeshPhysicalMaterial({
      color: WATER_SEASONS.spring.color,
      roughness: WATER_SEASONS.spring.roughness,
      metalness: WATER_SEASONS.spring.metalness,
      specularIntensity: 0.32,
      emissive: new THREE.Color("#000000"),
      emissiveIntensity: 0,
      ior: 1.33,
      transparent: true,
      opacity: WATER_SEASONS.spring.opacity,
      depthWrite: false,
    });
    material.onBeforeCompile = (shader) => {
      if (planarEnabled) shader.defines = { ...(shader.defines ?? {}), USE_PLANAR_REFLECTION: "" };
      shader.uniforms.uTime = uniforms.uTime;
      shader.uniforms.uFlow = uniforms.uFlow;
      shader.uniforms.uRipple = uniforms.uRipple;
      shader.uniforms.uRain = uniforms.uRain;
      shader.uniforms.uHalfWidth = uniforms.uHalfWidth;
      shader.uniforms.uWake = uniforms.uWake;
      shader.uniforms.uSkyColor = uniforms.uSkyColor;
      shader.uniforms.uSunDir = uniforms.uSunDir;
      shader.uniforms.uSunColor = uniforms.uSunColor;
      shader.uniforms.uMoonDir = uniforms.uMoonDir;
      shader.uniforms.uMoonColor = uniforms.uMoonColor;
      shader.uniforms.uDaylight = uniforms.uDaylight;
      shader.uniforms.uNight = uniforms.uNight;
      shader.uniforms.uDusk = uniforms.uDusk;
      shader.uniforms.uIce = uniforms.uIce;
      shader.uniforms.uIceShore = uniforms.uIceShore;
      shader.uniforms.uIceCenter = uniforms.uIceCenter;
      if (planarEnabled) {
        shader.uniforms.uReflectionMap = uniforms.uReflectionMap;
        shader.uniforms.uReflectMatrix = uniforms.uReflectMatrix;
        shader.uniforms.uReflectStrength = uniforms.uReflectStrength;
      }
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nattribute vec2 aFlow;\nattribute vec2 aFlowDir;\nvarying vec2 vRiverFlow;\nvarying vec2 vRiverDir;\nvarying vec3 vRiverWorld;"
        )
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvRiverFlow = aFlow;\nvRiverDir = aFlowDir;\nvRiverWorld = (modelMatrix * vec4(position, 1.0)).xyz;"
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          "#include <common>\nvarying vec2 vRiverFlow;\nvarying vec2 vRiverDir;\nvarying vec3 vRiverWorld;\nuniform float uTime;\nuniform float uFlow;\nuniform float uRipple;\nuniform float uRain;\nuniform float uHalfWidth;\nuniform vec4 uWake[6];\nuniform vec3 uSkyColor;\nuniform vec3 uSunDir;\nuniform vec3 uSunColor;\nuniform vec3 uMoonDir;\nuniform vec3 uMoonColor;\nuniform float uDaylight;\nuniform float uNight;\nuniform float uDusk;\nuniform float uIce;\nuniform float uIceShore;\nuniform float uIceCenter;\n#ifdef USE_PLANAR_REFLECTION\nuniform sampler2D uReflectionMap;\nuniform mat4 uReflectMatrix;\nuniform float uReflectStrength;\n#endif"
        )
        .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\n" + RIPPLE_FRAGMENT)
        .replace("#include <alphamap_fragment>", "#include <alphamap_fragment>\nfloat shore = smoothstep(0.55, 1.0, abs(vRiverFlow.y) / uHalfWidth);\ndiffuseColor.a *= mix(1.0, 0.62, shore);\nfloat foamEdge = smoothstep(0.86, 0.99, abs(vRiverFlow.y) / uHalfWidth);\nfloat foamPulse = 0.55 + 0.45 * sin(vRiverFlow.x * 2.4 - uTime * uFlow * 2.6);\nfloat foam = foamEdge * foamPulse;\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.85, 0.82), foam * 0.35);\nvec3 riverView = normalize(cameraPosition - vRiverWorld);\nfloat riverFresnel = pow(1.0 - clamp(riverView.y, 0.0, 1.0), 3.0);\nvec3 riverReflect = reflect(-riverView, vec3(0.0, 1.0, 0.0));\nfloat sunDot = max(dot(riverReflect, uSunDir), 0.0);\nfloat sunGlint = pow(sunDot, 120.0) * uDaylight;\nfloat sunWash = pow(sunDot, 6.0) * uDaylight;\nfloat moonGlint = pow(max(dot(riverReflect, uMoonDir), 0.0), 96.0) * uNight;\nfloat lampBand = smoothstep(0.62, 0.98, abs(vRiverFlow.y) / uHalfWidth) * uNight;\nfloat lampWave = 0.55 + 0.45 * sin(vRiverFlow.x * 1.9 - uTime * uFlow * 2.1 + vRiverFlow.y * 0.7);\ndiffuseColor.rgb = mix(diffuseColor.rgb, uSkyColor, 0.16 + riverFresnel * 0.5);\n#ifdef USE_PLANAR_REFLECTION\nvec4 reflectCoord = uReflectMatrix * vec4(vRiverWorld, 1.0);\nvec2 reflectUv = reflectCoord.xy / max(reflectCoord.w, 1e-4);\nreflectUv += vec2(sin(vRiverFlow.x * 0.35 + uTime * 0.9), cos(vRiverFlow.y * 0.3 - uTime * 0.7)) * 0.003 * uRipple;\nreflectUv = clamp(reflectUv, vec2(0.002), vec2(0.998));\nvec3 planarColor = max(texture2D(uReflectionMap, reflectUv).rgb, vec3(0.0));\nfloat planarWeight = uReflectStrength * (0.52 + 0.30 * riverFresnel);\ndiffuseColor.rgb = mix(diffuseColor.rgb, planarColor, planarWeight);\n#endif\ndiffuseColor.rgb += uSunColor * (sunGlint * 0.75 + sunWash * 0.1);\ndiffuseColor.rgb += uMoonColor * moonGlint * 0.45;\nfloat windowStreak = smoothstep(0.18, 0.92, 0.5 + 0.5 * sin(vRiverFlow.x * 0.9 + vRiverFlow.y * 0.12 - uTime * 0.4));\nfloat lampReflection = lampBand * (lampWave * (0.14 + 0.30 * uNight) + windowStreak * uNight * 0.16);\ndiffuseColor.rgb += vec3(1.0, 0.62, 0.28) * lampReflection;\nfloat reflectBand = smoothstep(0.50, 0.94, abs(vRiverFlow.y) / uHalfWidth);\nfloat reflectWave = 0.35 + 0.65 * sin(vRiverWorld.x * 0.16 - uTime * uFlow * 1.8 + vRiverWorld.z * 0.8);\ndiffuseColor.rgb += mix(uSkyColor, vec3(1.0, 0.58, 0.28), 0.55) * reflectBand * reflectWave * (0.2 + 0.18 * uNight);\nfloat iceShore = smoothstep(0.3, 1.0, abs(vRiverFlow.y) / uHalfWidth);\n// Two ledgers: the banks freeze and thaw on their own schedule, then the channel closes.\nfloat shoreIce = smoothstep(0.02, 0.34, uIceShore) * mix(0.35, 1.0, iceShore);\nfloat channelIce = smoothstep(0.48, 0.92, uIceCenter);\nfloat iceAmount = max(channelIce, shoreIce * mix(0.55, 1.0, iceShore));\nfloat iceCrack = smoothstep(0.82, 0.99, abs(sin(vRiverWorld.x * 0.63 + vRiverWorld.z * 0.47)));\nfloat iceSnow = smoothstep(0.55, 0.95, uIce) * smoothstep(0.18, 0.82, abs(sin(vRiverWorld.x * 1.7 + vRiverWorld.z * 1.3))) * 0.38;\nvec3 iceTint = mix(vec3(0.63, 0.74, 0.78), vec3(0.88, 0.93, 0.93), iceCrack);\niceTint = mix(iceTint, vec3(0.94, 0.96, 0.95), iceSnow);\ndiffuseColor.rgb = mix(diffuseColor.rgb, iceTint, iceAmount * 0.78);\ndiffuseColor.a = mix(diffuseColor.a, 0.92, iceAmount * 0.65);\ndiffuseColor.a = max(diffuseColor.a, foam * 0.5);")
        .replace("#include <dithering_fragment>", "#include <dithering_fragment>\nfloat reflEdge = abs(vRiverFlow.y) / uHalfWidth;\nfloat reflMask = 1.0 - smoothstep(0.55, 0.98, reflEdge);\nfloat reflWave = 0.5 + 0.5 * sin(vRiverWorld.x * 0.14 - uTime * uFlow * 1.7 + vRiverWorld.z * 0.9);\nvec3 reflTint = mix(uSkyColor, vec3(1.0, 0.55, 0.25), clamp(0.45 + 0.35 * uNight + 0.3 * uDusk, 0.0, 1.0));\ngl_FragColor.rgb += reflTint * reflMask * reflWave * (0.08 + 0.12 * uNight + 0.20 * uDusk);");
    };
    material.customProgramCacheKey = () => `${WATER_PROGRAM_KEY}-${planarEnabled ? "planar" : "base"}`;
    return material;
  }, [uniforms, planarEnabled]);
  const bedMaterial = useMemo(() => {
    const material = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      roughness: 1,
      vertexColors: true,
    });
    return material;
  }, [uniforms]);
  const bankMaterial = useMemo(() => {
    const material = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      roughness: 0.95,
      vertexColors: true,
    });
    return material;
  }, [uniforms]);
  const sandMaterial = useMemo(() => {
    const material = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      roughness: 1,
      vertexColors: true,
    });
    return material;
  }, [uniforms]);
  const quayMaterial = useMemo(() => {
    const material = new THREE.MeshStandardMaterial({
      color: new THREE.Color(NORTHERN_SONG_MATERIALS.stoneBank).multiplyScalar(0.88),
      roughness: 0.95,
      side: THREE.DoubleSide,
    });
    return material;
  }, [uniforms]);
  const copingMaterial = useMemo(() => {
    const material = new THREE.MeshStandardMaterial({
      color: new THREE.Color(NORTHERN_SONG_MATERIALS.stoneBank).multiplyScalar(1.06),
      roughness: 0.9,
      side: THREE.DoubleSide,
    });
    return material;
  }, [uniforms]);
  const tint = useRef(new THREE.Color(WATER_SEASONS.spring.color));
  const mud = useMemo(() => new THREE.Color(), []);
  const solarSky = useMemo(() => new THREE.Color("#e6d8b8"), []);
  const sunsetSky = useMemo(() => new THREE.Color("#d8864a"), []);
  const rainSample = useRef(0);
  const rainTarget = useRef(0);
  const iceTarget = useRef(0);
  const iceShoreTarget = useRef(0);
  const iceCenterTarget = useRef(0);
  const wakeSample = useRef(0);
  const wakes = uniforms.uWake.value as THREE.Vector4[];

  useEffect(() => {
    return () => {
      for (const geometry of Object.values(ribbon)) geometry?.dispose();
      waterMaterial.dispose();
      bedMaterial.dispose();
      bankMaterial.dispose();
      sandMaterial.dispose();
      quayMaterial.dispose();
      copingMaterial.dispose();
    };
  }, [ribbon, waterMaterial, bedMaterial, bankMaterial, sandMaterial, quayMaterial, copingMaterial]);

  useFrame((_, delta) => {
    const dt = Math.min(0.1, delta);
    const engine = useSimulationStore.getState().simulation?.engine;
    const minutes = engine?.clock.totalMinutes;
    // Simulation time keeps the flow frozen by pause and in step with the clock.
    uniforms.uTime.value = minutes === undefined ? uniforms.uTime.value + dt * 0.4 : minutes * 0.4;

    const season = engine?.clock.time.calendar?.season ?? "spring";
    const palette = WATER_SEASONS[season];
    const k = 1 - Math.exp(-2.2 * dt);
    mud.copy(SEASON_COLORS[season]).lerp(MUD_TINT, palette.turbidity);
    waterMaterial.color.lerp(tint.current.copy(mud), k);
    waterMaterial.roughness = THREE.MathUtils.lerp(waterMaterial.roughness, palette.roughness, k);
    waterMaterial.metalness = THREE.MathUtils.lerp(waterMaterial.metalness, palette.metalness, k);
    waterMaterial.opacity = THREE.MathUtils.lerp(waterMaterial.opacity, palette.opacity, k);
    const calendar = engine?.clock.time.calendar;
    const minuteOfDay = engine?.clock.time.minuteOfDay ?? 720;
    const moonPhase = useSimulationStore.getState().snapshot?.almanac?.moon?.phase;
    const solar = solarState(minuteOfDay, calendar ? dayOfYear(calendar.gregorian) : 1, moonPhase);
    const sunDir = solarVector(solar.sunAzimuthDeg, solar.sunElevationDeg, 1);
    const moonDir = solarVector(solar.moonAzimuthDeg, solar.moonElevationDeg, 1);
    uniforms.uSunDir.value.set(sunDir.x, sunDir.y, sunDir.z);
    uniforms.uMoonDir.value.set(moonDir.x, moonDir.y, moonDir.z);
    uniforms.uSunColor.value.set(solar.sunColor);
    uniforms.uMoonColor.value.set(solar.moonElevationDeg > 0 ? "#dfe8f2" : "#000000");
    uniforms.uMoonColor.value.multiplyScalar(solar.moonElevationDeg > 0 ? 0.35 + 0.65 * solar.moonIllumination : 0);
    uniforms.uDaylight.value = solar.sunIntensity;
    uniforms.uNight.value = THREE.MathUtils.smoothstep(solar.nightFactor, 0.55, 0.95);
    // The dome paints its own horizon, so the water cannot read scene.background
    // (a weather colour): the sun colour carries the warm dusk band into it.
    solarSky.set(solar.sunColor);
    const duskWeight = Math.max(0, 1 - Math.abs(solar.sunElevationDeg) / 10);
    uniforms.uDusk.value = duskWeight;
    if (uniforms.uDusk.value > 0.3) solarSky.copy(sunsetSky);
    else solarSky.set(solar.sunColor);
    uniforms.uSkyColor.value.lerp(solarSky, k);
    uniforms.uFlow.value = THREE.MathUtils.lerp(uniforms.uFlow.value, palette.flow, k);
    uniforms.uRipple.value = THREE.MathUtils.lerp(uniforms.uRipple.value, palette.ripple, k);

    rainSample.current += dt;
    if (rainSample.current >= WEATHER_SAMPLE_SECONDS && engine) {
      rainSample.current = 0;
      const weatherMinute = minutes ?? engine.clock.totalMinutes;
      rainTarget.current = rainStrength(engine.weather.stateAt(weatherMinute).type);
      const climate = engine.weather.climateFor(weatherMinute);
      iceTarget.current = climate.iceCoverage;
      iceShoreTarget.current = climate.iceShoreCoverage;
      iceCenterTarget.current = climate.iceCenterCoverage;
    }
    uniforms.uIce.value = THREE.MathUtils.lerp(uniforms.uIce.value, iceTarget.current, 1 - Math.exp(-0.7 * dt));
    uniforms.uIceShore.value = THREE.MathUtils.lerp(uniforms.uIceShore.value, iceShoreTarget.current, 1 - Math.exp(-0.7 * dt));
    uniforms.uIceCenter.value = THREE.MathUtils.lerp(uniforms.uIceCenter.value, iceCenterTarget.current, 1 - Math.exp(-0.7 * dt));
    uniforms.uRain.value = THREE.MathUtils.lerp(uniforms.uRain.value, rainTarget.current, 1 - Math.exp(-1.8 * dt));

    wakeSample.current += dt;
    if (wakeSample.current >= WAKE_SAMPLE_SECONDS && engine) {
      wakeSample.current = 0;
      let slot = 0;
      for (const boat of engine.boatTransforms()) {
        if (slot >= WAKE_SLOTS) break;
        if (boat.speed < 0.05) continue;
        // River traffic cruises at roughly 0.2–1.2 m/s in this scale, so a pure
        // speed ratio would leave even a sailing boat invisible. Keep a small
        // floor that grows with speed, and let the shader fade it out quickly.
        const strength = Math.min(1, 0.24 + boat.speed / 2);
        const dx = Math.sin(boat.heading);
        const dz = Math.cos(boat.heading);
        wakes[slot]!.set(boat.position.x - dx * 2.2, boat.position.z - dz * 2.2, dx * strength, dz * strength);
        slot += 1;
      }
      for (let index = slot; index < WAKE_SLOTS; index += 1) wakes[index]!.set(0, 0, 0, 0);
    }

    if (planar && waterMesh.current && camera instanceof THREE.PerspectiveCamera) {
      planar.render(gl, scene, camera, waterMesh.current);
      uniforms.uReflectStrength.value = planar.isReady ? 1 : 0;
    }
  });

  return (
    <group>
      {ribbon.bed && <mesh geometry={ribbon.bed} material={bedMaterial} receiveShadow />}
      {ribbon.sand && <mesh geometry={ribbon.sand} material={sandMaterial} receiveShadow />}
      {ribbon.water && <mesh ref={waterMesh} geometry={ribbon.water} material={waterMaterial} renderOrder={2} receiveShadow />}
      {ribbon.bank && <mesh geometry={ribbon.bank} material={bankMaterial} receiveShadow />}
      {ribbon.quay && <mesh geometry={ribbon.quay} material={quayMaterial} receiveShadow />}
      {ribbon.coping && <mesh geometry={ribbon.coping} material={copingMaterial} receiveShadow />}
    </group>
  );
}
