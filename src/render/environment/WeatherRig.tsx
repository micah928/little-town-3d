import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useSimulationStore } from "../store/useSimulationStore";
import { useTownStore } from "../store/useTownStore";
import { planRainDetails } from "./rain-details";
import { GPUSnow } from "../particles/GPUSnow";
import { readSnowMode } from "../particles/snow-mode";
import { weatherEffects } from "../../simulation/weather/weather-effects";
import type { WeatherState, WeatherType } from "../../simulation/weather/weather-types";
import type { Season } from "../../simulation/calendar/calendar-types";
import { DUSK_SUN, NIGHT_SKY, NIGHT_SUN, warmthFactor } from "./day-night";
import { daylightSignal } from "./daylight-signal";
import { solarState } from "./sky/solar";
import { dayOfYear, solarVector } from "./sky/sky-direction";

/** Sky tint per state; the renderer lerps towards it, it never snaps. */
const SKY_COLORS: Record<WeatherType, string> = {
  clear: "#bcd9ea",
  cloudy: "#c6d5dc",
  overcast: "#adb9bd",
  "light-rain": "#9fb0b6",
  "moderate-rain": "#8fa1a8",
  "heavy-rain": "#7d8f96",
  fog: "#c3cbc9",
  // Snow is a bright overcast: pale enough for white flakes to read against it.
  snow: "#c4d1da",
};

/** Sun and fill multipliers: rain flattens the light instead of darkening it. */
const SUN_FACTOR: Record<WeatherType, number> = {
  clear: 1,
  cloudy: 0.86,
  overcast: 0.6,
  "light-rain": 0.5,
  "moderate-rain": 0.4,
  "heavy-rain": 0.32,
  fog: 0.55,
  snow: 0.5,
};

const FILL_FACTOR: Record<WeatherType, number> = {
  clear: 1,
  cloudy: 1,
  overcast: 1.05,
  "light-rain": 1.08,
  "moderate-rain": 1.1,
  "heavy-rain": 1.12,
  fog: 1.15,
  // Snow bounces light: keep the fill above heavy rain so the town is not dim.
  snow: 1.14,
};

/** How much of the rain sheet is on, 0–1. One mesh, never one drop per mesh. */
const RAIN_LEVEL: Record<WeatherType, number> = {
  clear: 0,
  cloudy: 0,
  overcast: 0,
  "light-rain": 0.35,
  "moderate-rain": 0.65,
  "heavy-rain": 1,
  fog: 0,
  snow: 0,
};

/** How much of the snow sheet is on, 0–1. Rain and snow never share a level. */
const SNOW_LEVEL: Record<WeatherType, number> = {
  clear: 0,
  cloudy: 0,
  overcast: 0,
  "light-rain": 0,
  "moderate-rain": 0,
  "heavy-rain": 0,
  fog: 0,
  snow: 1,
};

/**
 * Seasons tint the same sky rather than rebuilding the scene: a spring morning is
 * a touch green, summer a touch blue, autumn amber and winter pale blue. The
 * multipliers stay small on purpose — the weather still owns the big change.
 */
const SEASON_SKY: Record<Season, [number, number, number]> = {
  spring: [0.94, 1.02, 0.95],
  summer: [1, 1.01, 1.06],
  autumn: [1.16, 0.98, 0.78],
  winter: [0.88, 0.97, 1.18],
};

/** Ambient tint per season; this is what actually reads in a wide shot. */
const SEASON_FILL: Record<Season, string> = {
  spring: "#eaf2e0",
  summer: "#f4f7ea",
  autumn: "#ffe7c8",
  winter: "#dfe9ff",
};

const SEASON_SUN: Record<Season, string> = {
  spring: "#fff3e0",
  summer: "#fff8e8",
  autumn: "#ffe9c9",
  winter: "#eef4ff",
};

const RAIN_COUNT = 1600;
const RAIN_BOX = 50;
const RAIN_HEIGHT = 36;
/** The sheet hangs between the camera and what it looks at, not at its feet. */
const RAIN_REACH = 45;
/** ?snow=cpu keeps the instanced fallback; the GPU sheet is the default. */
const SNOW_MODE = readSnowMode(window.location.search);
const SNOW_COUNT = 2000;
const SNOW_BOX = 62;
const SNOW_HEIGHT = 30;
/** Snow rides closer than rain so a single flake still reads at street level. */
const SNOW_REACH = 26;
/** One fixed world bearing; the snow profile owns only how fast it blows. */
const SNOW_WIND_X = 0.55;
const SNOW_WIND_Z = 0.24;
/** A single dark sheet under the town reads as wet ground; no per-surface work. */
const WET_SIZE = 1200;
const SAMPLE_SECONDS = 0.25;
/** Radius the key light sits on; wide enough to clear the tallest pagoda. */
const SUN_DISTANCE = 220;

interface BaseLighting {
  sun: number;
  fill: number;
  fogNear: number;
  fogFar: number;
  sky: THREE.Color;
}

/**
 * Weather visuals: sky tint, fog reach and light level follow the simulated sky,
 * and rain is one instanced sheet of drops that falls around the camera. It only
 * reads the engine; it never decides the weather.
 */
export function WeatherRig() {
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const sunRef = useRef<THREE.DirectionalLight | null>(null);
  const fillRef = useRef<THREE.HemisphereLight | null>(null);
  const baseRef = useRef<BaseLighting | null>(null);
  const sampleRef = useRef(0);
  const stateRef = useRef<WeatherState | null>(null);
  const rainRef = useRef<THREE.InstancedMesh | null>(null);
  const snowRef = useRef<THREE.InstancedMesh | null>(null);
  const snowClockRef = useRef(0);
  const snowWindRef = useRef(0);
  // WeatherRig decides, GPUSnow draws: one owner for the weather, one for pixels.
  const snowDrive = useRef({ level: 0, wind: 0 });

  const rain = useMemo(() => {
    const geometry = new THREE.BoxGeometry(0.05, 0.62, 0.05);
    const material = new THREE.MeshBasicMaterial({
      color: "#dcecf6",
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });
    const drops = new Float32Array(RAIN_COUNT * 4);
    // Fixed lattice jitter, not Math.random: two screenshots of the same minute
    // should show the same sheet.
    let noise = 0.37;
    const next = (): number => {
      noise = (noise * 9301 + 49297) % 233280;
      return noise / 233280;
    };
    for (let index = 0; index < RAIN_COUNT; index += 1) {
      drops[index * 4] = (next() - 0.5) * RAIN_BOX;
      drops[index * 4 + 1] = next() * RAIN_HEIGHT;
      drops[index * 4 + 2] = (next() - 0.5) * RAIN_BOX;
      drops[index * 4 + 3] = 8 + next() * 6;
    }
    return { geometry, material, drops };
  }, []);
  const snow = useMemo(() => {
    // One quad per flake, billboarded in the frame; the whole fall is a single
    // InstancedMesh, never one Mesh per flake.
    const geometry = new THREE.PlaneGeometry(0.17, 0.17);
    // A soft round flake: white alpha sprite generated in code, no image asset.
    // Front side only, so the transparent quad never needs a second pass.
    const canvas = typeof document === "undefined" ? null : document.createElement("canvas");
    let texture: THREE.CanvasTexture | null = null;
    if (canvas) {
      canvas.width = 32;
      canvas.height = 32;
      const context = canvas.getContext("2d");
      if (context) {
        const gradient = context.createRadialGradient(16, 16, 0, 16, 16, 16);
        gradient.addColorStop(0, "rgba(255,255,255,1)");
        gradient.addColorStop(0.5, "rgba(255,255,255,0.85)");
        gradient.addColorStop(1, "rgba(255,255,255,0)");
        context.fillStyle = gradient;
        context.fillRect(0, 0, 32, 32);
        texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
      }
    }
    const material = new THREE.MeshBasicMaterial({
      color: "#ffffff",
      map: texture,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    });
    // x, y, z, phase, fall speed (m/s), size; a fixed lattice, not Math.random,
    // so the same minute always shows the same fall.
    const flakes = new Float32Array(SNOW_COUNT * 6);
    let noise = 0.61;
    const next = (): number => {
      noise = (noise * 9301 + 49297) % 233280;
      return noise / 233280;
    };
    for (let index = 0; index < SNOW_COUNT; index += 1) {
      const offset = index * 6;
      flakes[offset] = (next() - 0.5) * SNOW_BOX;
      flakes[offset + 1] = next() * SNOW_HEIGHT;
      flakes[offset + 2] = (next() - 0.5) * SNOW_BOX;
      flakes[offset + 3] = next() * Math.PI * 2;
      flakes[offset + 4] = 1.1 + next() * 1.2;
      flakes[offset + 5] = 0.7 + next() * 0.8;
    }
    return { geometry, material, flakes, texture };
  }, []);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tint = useMemo(() => new THREE.Color(), []);
  const nightTint = useMemo(() => new THREE.Color(), []);
  const lampTint = useMemo(() => new THREE.Color(), []);
  const forward = useMemo(() => new THREE.Vector3(), []);
  const wet = useMemo(() => {
    const geometry = new THREE.PlaneGeometry(WET_SIZE, WET_SIZE);
    geometry.rotateX(-Math.PI / 2);
    const material = new THREE.MeshBasicMaterial({
      color: "#2b3a3c",
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    return { geometry, material };
  }, []);
  const wetRef = useRef<THREE.Mesh | null>(null);
  const puddleRef = useRef<THREE.InstancedMesh | null>(null);
  const dripRef = useRef<THREE.InstancedMesh | null>(null);
  const levelRef = useRef(0);
  const clockRef = useRef(0);
  const world = useTownStore((state) => state.world);
  // Puddle and drip anchors come from the generated world, never from Math.random:
  // the same city always gets the same leaks.
  const details = useMemo(() => (world ? planRainDetails(world) : { puddles: [], drips: [] }), [world]);
  const puddles = useMemo(() => {
    const geometry = new THREE.CircleGeometry(1, 14);
    geometry.rotateX(-Math.PI / 2);
    const material = new THREE.MeshBasicMaterial({
      color: "#2f4247",
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    return { geometry, material };
  }, []);
  const drips = useMemo(() => {
    // Long enough to read from a street corner: a 1.1 m streak vanished at 40 m.
    const geometry = new THREE.BoxGeometry(0.05, 1.7, 0.05);
    const material = new THREE.MeshBasicMaterial({
      color: "#d9ecf5",
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
    });
    return { geometry, material };
  }, []);

  useEffect(() => {
    const sun = scene.getObjectByProperty("isDirectionalLight", true) as THREE.DirectionalLight | null;
    const fill = scene.getObjectByProperty("isHemisphereLight", true) as THREE.HemisphereLight | null;
    sunRef.current = sun;
    fillRef.current = fill;
    const fog = scene.fog as THREE.Fog | null;
    const sky = scene.background instanceof THREE.Color ? scene.background.clone() : new THREE.Color("#cfd9d4");
    baseRef.current = {
      sun: sun?.intensity ?? 2,
      fill: fill?.intensity ?? 1.2,
      fogNear: fog?.near ?? 190,
      fogFar: fog?.far ?? 520,
      sky,
    };
  }, [scene]);

  useEffect(() => {
    return () => {
      rain.geometry.dispose();
      rain.material.dispose();
    };
  }, [rain]);
  useEffect(() => {
    return () => {
      snow.geometry.dispose();
      snow.material.dispose();
      snow.texture?.dispose();
    };
  }, [snow]);
  useEffect(() => {
    return () => {
      wet.geometry.dispose();
      wet.material.dispose();
    };
  }, [wet]);
  useEffect(() => {
    return () => {
      puddles.geometry.dispose();
      puddles.material.dispose();
      drips.geometry.dispose();
      drips.material.dispose();
    };
  }, [puddles, drips]);

  // Puddles never move; write their matrices once the mesh exists.
  useEffect(() => {
    const mesh = puddleRef.current;
    if (!mesh) return;
    details.puddles.forEach((spot, index) => {
      dummy.position.set(spot.x, 0.055 + (index % 7) * 0.001, spot.z);
      dummy.rotation.set(0, spot.rotation, 0);
      dummy.scale.set(spot.radius, 1, spot.radius * 0.66);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    });
    mesh.count = details.puddles.length;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.visible = false;
  }, [details, dummy]);

  useFrame((_, delta) => {
    const mesh = rainRef.current;
    const base = baseRef.current;
    const engine = useSimulationStore.getState().simulation?.engine;
    const step = Math.min(0.25, delta);
    if (!base) return;

    sampleRef.current += delta;
    if (sampleRef.current >= SAMPLE_SECONDS && engine) {
      sampleRef.current = 0;
      const state = engine.weather.stateAt(engine.clock.totalMinutes);
      stateRef.current = state;
      const effects = weatherEffects(state);
      const k = 1 - Math.exp(-2.2 * SAMPLE_SECONDS);
      const sun = sunRef.current;
      const fill = fillRef.current;
      // One owner for light: the sun's height is the clock's, the weather only
      // dims it. Night keeps a moonlight floor so the city never goes black.
      const minuteOfDay = engine.clock.time.minuteOfDay;
      const warm = warmthFactor(minuteOfDay);
      // One owner for direction too: the same solar model the sky dome draws
      // aims the key light, so the disc and the shadows cannot drift apart.
      // After dark the moon takes over the slot instead of leaving the light
      // parked at a daytime angle.
      const calendar = engine.clock.time.calendar;
      const moonPhase = useSimulationStore.getState().snapshot?.almanac?.moon?.phase;
      const solar = solarState(minuteOfDay, calendar ? dayOfYear(calendar.gregorian) : 1, moonPhase);
      // Daylight follows the sun's real height instead of a fixed clock window: in
      // February the sun is already 25 degrees down at 19:20, and the clock ramp
      // left the town lit under a night sky.
      const day = THREE.MathUtils.smoothstep(solar.sunElevationDeg, -7, 5);
      // Ambient hangs on a little longer than the beam: a silhouette town against a
      // copper sky loses the streets entirely.
      const fillDay = THREE.MathUtils.smoothstep(solar.sunElevationDeg, -13, 4);
      const night = 1 - day;
      // Decorative unlit layers (river foam) read the same day factor the sky uses.
      daylightSignal.value = day;
      const moonlight = solar.nightFactor > 0.5;
      const azimuth = moonlight ? solar.moonAzimuthDeg : solar.sunAzimuthDeg;
      const elevation = moonlight ? solar.moonElevationDeg : solar.sunElevationDeg;
      const aim = solarVector(azimuth, elevation, SUN_DISTANCE);
      // Night keeps a moonlight floor rather than daylight: the sky dome now
      // draws a real night, and a lit town under it reads as overcast noon.
      // The moonlight floor ramps in only once the sun is well down: a flat floor
      // made civil twilight look like a lit town under an overcast noon.
      const deep = THREE.MathUtils.smoothstep(solar.nightFactor, 0.62, 0.96);
      // The almanac phase drives how much moon there is to reflect; a new moon
      // keeps only the town's own light instead of a full-moon floor.
      const moonlit = 0.35 + 0.65 * solar.moonIllumination;
      const nightFloor = 0.06 + 0.10 * deep * moonlit;
      const fillFloor = 0.10 + 0.16 * deep * moonlit;
      if (sun) {
        sun.position.set(aim.x, aim.y, aim.z);
        sun.intensity = THREE.MathUtils.lerp(sun.intensity, base.sun * SUN_FACTOR[state.type] * (nightFloor + 0.93 * day), k);
      }
      if (fill) fill.intensity = THREE.MathUtils.lerp(fill.intensity, base.fill * FILL_FACTOR[state.type] * (fillFloor + 0.85 * fillDay), k);
      const fog = scene.fog as THREE.Fog | null;
      if (fog) {
        // Fog keeps the near bank readable and only fades the far city; a low
        // near plane washed the whole frame, which read as a grey screen.
        const fogWeather = state.type === "fog";
        const reach = fogWeather ? 0.9 + 0.1 * effects.visibility : 0.5 + 0.5 * effects.visibility;
        const nearScale = fogWeather ? 1.45 : 0.65 + 0.35 * effects.visibility;
        fog.near = THREE.MathUtils.lerp(fog.near, base.fogNear * nearScale, k);
        fog.far = THREE.MathUtils.lerp(fog.far, base.fogFar * reach, k);
      }
      const season = engine.clock.time.calendar?.season ?? "spring";
      const seasonMix = SEASON_SKY[season];
      const sky = tint.set(SKY_COLORS[state.type]);
      sky.setRGB(sky.r * seasonMix[0], sky.g * seasonMix[1], sky.b * seasonMix[2]);
      // Night keeps a little of the weather's own colour, then sinks to ink.
      nightTint.set(NIGHT_SKY).lerp(sky, 0.18);
      sky.lerp(nightTint, night);
      if (fog) fog.color.lerp(sky, k);
      if (scene.background instanceof THREE.Color) {
        scene.background.lerp(sky, k);
      }
      if (sun) {
        nightTint.set(SEASON_SUN[season]).lerp(tint.set(NIGHT_SUN), night);
        sun.color.lerp(nightTint.lerp(lampTint.set(DUSK_SUN), warm * 0.7 * day), k);
      }
      if (fill) fill.color.lerp(tint.set(SEASON_FILL[season]), k);
      const level = RAIN_LEVEL[state.type];
      levelRef.current = level;
      if (mesh) {
        mesh.count = Math.round(RAIN_COUNT * level);
        mesh.visible = mesh.count > 0;
      }
      const snowLevel = SNOW_LEVEL[state.type];
      snowWindRef.current = state.type === "snow" ? state.windStrength : 0;
      snowDrive.current.level = snowLevel;
      snowDrive.current.wind = snowWindRef.current;
      const flakeMesh = snowRef.current;
      if (flakeMesh) {
        flakeMesh.count = Math.round(SNOW_COUNT * snowLevel);
        flakeMesh.visible = flakeMesh.count > 0;
      }
      const wetness = engine?.weather.climateFor(engine.clock.totalMinutes).surfaceWetness ?? 0;
      const sheet = wetRef.current;
      if (sheet) {
        wet.material.opacity = THREE.MathUtils.lerp(wet.material.opacity, 0.16 * level + 0.1 * wetness, k);
        sheet.visible = wet.material.opacity > 0.01;
      }
      puddles.material.opacity = THREE.MathUtils.lerp(puddles.material.opacity, 0.5 * level + 0.15 * wetness, k);
      const spots = puddleRef.current;
      if (spots) spots.visible = puddles.material.opacity > 0.02;
      const dripsMesh = dripRef.current;
      if (dripsMesh) {
        dripsMesh.count = Math.round(details.drips.length * level);
        dripsMesh.visible = dripsMesh.count > 0;
      }
    }

    // Drips fall from their own eave, each on its own phase, and land silently.
    const dripsMesh = dripRef.current;
    if (dripsMesh && dripsMesh.count > 0) {
      clockRef.current += step;
      const now = clockRef.current;
      for (let index = 0; index < dripsMesh.count; index += 1) {
        const drip = details.drips[index];
        if (!drip) continue;
        const fall = (drip.phase + now * drip.speed) % Math.max(1, drip.y);
        dummy.position.set(drip.x, drip.y - fall, drip.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        dripsMesh.setMatrixAt(index, dummy.matrix);
      }
      dripsMesh.instanceMatrix.needsUpdate = true;
    }

    // Snow: fall, sway on its own phase, drift with the wind, wrap around the
    // camera, then billboard each quad. All 2,000 flakes stay in one buffer.
    const flakeMesh = snowRef.current;
    if (flakeMesh && flakeMesh.count > 0) {
      snowClockRef.current += step;
      const now = snowClockRef.current;
      const wind = snowWindRef.current;
      camera.getWorldDirection(forward);
      const centerX = camera.position.x + forward.x * SNOW_REACH;
      const centerY = camera.position.y + forward.y * SNOW_REACH + 2;
      const centerZ = camera.position.z + forward.z * SNOW_REACH;
      const half = SNOW_BOX / 2;
      const driftX = wind * SNOW_WIND_X * now;
      const driftZ = wind * SNOW_WIND_Z * now;
      const flakes = snow.flakes;
      const visible = flakeMesh.count;
      for (let index = 0; index < visible; index += 1) {
        const offset = index * 6;
        let y = flakes[offset + 1] - flakes[offset + 4] * step;
        if (y < 0) y += SNOW_HEIGHT;
        flakes[offset + 1] = y;
        const phase = flakes[offset + 3];
        const rawX = flakes[offset] + driftX + Math.sin(now * 0.7 + phase) * 0.6;
        const rawZ = flakes[offset + 2] + driftZ + Math.cos(now * 0.55 + phase * 1.3) * 0.45;
        // Wrap into the box that travels with the camera; a flake is never left behind.
        const x = ((((rawX + half) % SNOW_BOX) + SNOW_BOX) % SNOW_BOX) - half;
        const z = ((((rawZ + half) % SNOW_BOX) + SNOW_BOX) % SNOW_BOX) - half;
        dummy.position.set(centerX + x, centerY + y - SNOW_HEIGHT / 2, centerZ + z);
        dummy.rotation.set(0, 0, phase + now * 0.35);
        dummy.quaternion.premultiply(camera.quaternion);
        dummy.scale.setScalar(flakes[offset + 5]);
        dummy.updateMatrix();
        flakeMesh.setMatrixAt(index, dummy.matrix);
      }
      flakeMesh.instanceMatrix.needsUpdate = true;
    }

    if (!mesh || mesh.count === 0) return;
    // Fall: the sheet rides in front of the camera so the view always has rain.
    camera.getWorldDirection(forward);
    const centerX = camera.position.x + forward.x * RAIN_REACH;
    const centerY = camera.position.y + forward.y * RAIN_REACH;
    const centerZ = camera.position.z + forward.z * RAIN_REACH;
    const drops = rain.drops;
    const visible = mesh.count;
    for (let index = 0; index < visible; index += 1) {
      const offset = index * 4;
      let y = drops[offset + 1] - drops[offset + 3] * step;
      if (y < 0) y += RAIN_HEIGHT;
      drops[offset + 1] = y;
      dummy.position.set(
        centerX + drops[offset],
        centerY + y - RAIN_HEIGHT / 2,
        centerZ + drops[offset + 2],
      );
      dummy.rotation.set(0, 0, 0.08);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <mesh ref={wetRef} args={[wet.geometry, wet.material]} position={[0, 0.04, 0]} renderOrder={1} visible={false} />
      <instancedMesh ref={rainRef} args={[rain.geometry, rain.material, RAIN_COUNT]} frustumCulled={false} visible={false} />
      {SNOW_MODE === "gpu" ? (
        <GPUSnow drive={snowDrive} />
      ) : (
        <instancedMesh
          ref={snowRef}
          args={[snow.geometry, snow.material, SNOW_COUNT]}
          frustumCulled={false}
          visible={false}
          renderOrder={2}
        />
      )}
      <instancedMesh
        ref={puddleRef}
        args={[puddles.geometry, puddles.material, Math.max(1, details.puddles.length)]}
        frustumCulled={false}
        visible={false}
        renderOrder={1}
      />
      <instancedMesh
        ref={dripRef}
        args={[drips.geometry, drips.material, Math.max(1, details.drips.length)]}
        frustumCulled={false}
        visible={false}
      />
    </>
  );
}
