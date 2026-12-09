import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Season } from "../../../simulation/calendar/calendar-types";
import type { WeatherType } from "../../../simulation/weather/weather-types";
import { DUSK_SUN } from "../day-night";
import { solarState } from "./solar";
import type { SolarState } from "./solar";

/** The dome rides on the camera; 600 m still sits beyond every roof and tower. */
export const SKY_RADIUS = 600;
export const SKY_WIDTH_SEGMENTS = 32;
export const SKY_HEIGHT_SEGMENTS = 16;

export interface SkyDomeProps {
  minuteOfDay: number;
  dayOfYear: number;
  weather: WeatherType;
  season: Season;
  /** The almanac phase, when available; otherwise the local day-number fallback. */
  moonPhase?: number;
}

interface WeatherSky {
  /** 0 = clear, 1 = the whole dome is cloud. */
  cloud: number;
  /** How far the colour sinks towards grey. */
  grey: number;
  /** Overall brightness loss; snow stays bright, heavy rain does not. */
  dim: number;
}

const WEATHER_SKY: Record<WeatherType, WeatherSky> = {
  // A clear day still carries a few drifting wisps; the shader's 0.12 skip
  // threshold is deliberately below this so the layer is never a static sky.
  clear: { cloud: 0.18, grey: 0.03, dim: 0 },
  cloudy: { cloud: 0.42, grey: 0.22, dim: 0.02 },
  overcast: { cloud: 0.7, grey: 0.55, dim: 0.08 },
  "light-rain": { cloud: 0.84, grey: 0.72, dim: 0.12 },
  "moderate-rain": { cloud: 0.94, grey: 0.86, dim: 0.17 },
  "heavy-rain": { cloud: 1, grey: 0.95, dim: 0.24 },
  fog: { cloud: 0.55, grey: 0.88, dim: 0.06 },
  // Snow keeps a bright overcast: pale enough for white flakes to read.
  snow: { cloud: 0.88, grey: 0.62, dim: 0.04 },
};

/** Mirrors WeatherRig.tsx:78-83: the weather still owns the big change. */
const SEASON_SKY_TINT: Record<Season, readonly [number, number, number]> = {
  spring: [0.94, 1.02, 0.95],
  summer: [1, 1.01, 1.06],
  autumn: [1.16, 0.98, 0.78],
  winter: [0.88, 0.97, 1.18],
};

/** Authored sRGB, written straight to the framebuffer: the dome is the reference sky. */
const PALETTE = {
  zenithDay: "#7e96a6",
  horizonDay: "#e6d8b8",
  zenithNight: "#152438",
  horizonNight: "#22303c",
};

const VERTEX_SHADER = `varying vec3 vDir;

void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT_SHADER = `uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform vec3 uSunColor;
uniform vec3 uTwilightColor;
uniform vec3 uSeasonTint;
uniform vec3 uZenithDay;
uniform vec3 uHorizonDay;
uniform vec3 uZenithNight;
uniform vec3 uHorizonNight;
uniform float uSunIntensity;
uniform float uMoonPhase;
uniform float uMoonFlip;
uniform float uNight;
uniform float uDay;
uniform float uTwilight;
uniform float uCloud;
uniform float uGrey;
uniform float uDim;
uniform float uStar;
uniform float uStarRotation;
uniform float uTime;
uniform float uToneExposure;
// 0 = ACES filmic, 1 = AgX. Must match renderer.toneMapping; one owner, two curves.
uniform int uToneMode;

varying vec3 vDir;

const float TAU = 6.28318530718;

// Sin-free hashes: sin(large argument) loses enough precision on a software
// rasteriser to collapse the noise into hard-edged cells.
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float hash13(vec3 p) {
  vec3 p3 = fract(p * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

// The dome mixes colours that were authored against a display-referred output,
// but the frame now has one global tone mapper (OutputPass). ACES's toe costs
// about 3x at the night sky's 0.013 linear, which crushes the gradient instead
// of shaping it. Inverting the curve here hands the tone mapper a radiance that
// maps back onto the authored value, so the palette survives the migration.
const mat3 SKY_ACES_IN = mat3(
  vec3(0.59719, 0.07600, 0.02840),
  vec3(0.35458, 0.90834, 0.13383),
  vec3(0.04823, 0.01566, 0.83777)
);
const mat3 SKY_ACES_OUT = mat3(
  vec3( 1.60475, -0.10208, -0.00327),
  vec3(-0.53108,  1.10813, -0.07276),
  vec3(-0.07367, -0.00605,  1.07602)
);

// AgX (three r160+): wider shoulder, gentler hue skew in the highlights, but it
// also darkens midtones. Same trick applies — invert it so the authored palette
// survives, and let the comparison be about the town, not about a shifted sky.
const mat3 SKY_SRGB_TO_REC2020 = mat3(
  vec3(0.6274, 0.0691, 0.0164),
  vec3(0.3293, 0.9195, 0.0880),
  vec3(0.0433, 0.0113, 0.8956)
);
const mat3 SKY_REC2020_TO_SRGB = mat3(
  vec3( 1.6605, -0.1246, -0.0182),
  vec3(-0.5876,  1.1329, -0.1006),
  vec3(-0.0728, -0.0083,  1.1187)
);
const mat3 SKY_AGX_IN = mat3(
  vec3(0.856627153315983,  0.137318972929847, 0.11189821299995),
  vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903),
  vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859)
);
const mat3 SKY_AGX_OUT = mat3(
  vec3( 1.1271005818144368, -0.1413297634984383, -0.14132976349843826),
  vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294),
  vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405)
);

vec3 skyAgxContrast(vec3 x) {
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}

vec3 skyAgxToneMap(vec3 color) {
  color *= uToneExposure;
  color = SKY_SRGB_TO_REC2020 * color;
  color = SKY_AGX_IN * color;
  color = max(color, vec3(1e-10));
  color = log2(color);
  color = clamp((color + 12.47393) / 16.5000, 0.0, 1.0);
  color = skyAgxContrast(color);
  color = SKY_AGX_OUT * color;
  color = pow(max(vec3(0.0), color), vec3(2.2));
  color = SKY_REC2020_TO_SRGB * color;
  return clamp(color, 0.0, 1.0);
}

vec3 skyToneMap(vec3 color) {
  if (uToneMode == 1) return skyAgxToneMap(color);
  color *= uToneExposure / 0.6;
  color = SKY_ACES_IN * color;
  vec3 a = color * (color + 0.0245786) - 0.000090537;
  vec3 b = color * (0.983729 * color + 0.4329510) + 0.238081;
  return clamp(SKY_ACES_OUT * (a / b), 0.0, 1.0);
}

// Damped multiplicative inversion: the step clamp keeps a channel from
// overshooting when the ACES matrices couple it to its neighbours.
vec3 skyInverseToneMap(vec3 target) {
  vec3 v = max(target, 0.0);
  for (int i = 0; i < 8; i++) {
    vec3 f = skyToneMap(v);
    v = min(v * clamp(target / max(f, vec3(1e-4)), vec3(0.1), vec3(10.0)), vec3(128.0));
  }
  return v;
}
float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

// Three octaves, each rotated and rescaled: a stack that keeps one orientation
// leaves the lattice visible as rectangles once the plane projection stretches it.
float cloudField(vec2 p) {
  mat2 rotA = mat2(0.7986, 0.6020, -0.6020, 0.7986);
  mat2 rotB = mat2(0.5406, -0.8415, 0.8415, 0.5406);
  float n = valueNoise(p) * 0.56;
  n += valueNoise(rotA * p * 2.13 + vec2(5.2, 1.3)) * 0.29;
  n += valueNoise(rotB * p * 4.37 + vec2(9.7, 3.4)) * 0.15;
  return n;
}

// One star per lattice cell, drawn from the cell hash: no texture, no CPU work.
// Three size/brightness tiers live in the same cell draw, so the extra density
// costs no additional lattice lookups.
vec3 starField(vec3 dir) {
  vec3 p = dir * 190.0;
  vec3 cell = floor(p);
  vec3 f = fract(p) - 0.5;
  float seed = hash13(cell);
  float presence = smoothstep(0.956, 0.994, seed);
  float mid = smoothstep(0.974, 0.996, seed);
  float big = smoothstep(0.988, 1.0, seed);
  float radius = mix(mix(0.12, 0.20, mid), 0.34, big);
  vec3 jitter = vec3(hash13(cell + 1.7), hash13(cell + 5.3), hash13(cell + 9.1)) - 0.5;
  float core = 1.0 - smoothstep(0.02, radius, length(f - jitter * 0.8));
  float twinkle = 0.82 + 0.18 * sin(uTime * 0.55 + seed * 90.0);
  float tone = hash13(cell + 27.3);
  vec3 tint = mix(vec3(0.84, 0.90, 1.0), vec3(1.0, 0.93, 0.82), step(0.72, tone));
  tint = mix(tint, vec3(0.70, 0.82, 1.0), step(0.94, tone));
  float gain = mix(mix(0.36, 0.72, mid), 1.28, big);
  return tint * presence * core * twinkle * gain;
}

void main() {
  vec3 dir = normalize(vDir);
  float height = dir.y;

  // 青灰 zenith over 米黄 horizon by day; 墨蓝 once the sun is gone.
  float up = smoothstep(0.0, 0.42, height);
  vec3 daySky = mix(uHorizonDay, uZenithDay, up);
  vec3 nightSky = mix(uHorizonNight, uZenithNight, up);
  // One owner for the day/night blend: the same sun-height ramp the lights use,
  // so the town can never go black under a lit sky (or the reverse).
  vec3 sky = mix(daySky, nightSky, 1.0 - uDay);
  sky *= mix(vec3(1.0), uSeasonTint, 0.9);

  // Twilight: the warm band sits on the sun's side of the sky and hugs the horizon.
  vec3 flatDir = normalize(vec3(dir.x, 0.0, dir.z) + vec3(1e-5));
  vec3 flatSun = normalize(vec3(uSunDir.x, 0.0, uSunDir.z) + vec3(1e-5));
  float sunSide = clamp(dot(flatDir, flatSun) * 0.5 + 0.5, 0.0, 1.0);
  float horizonBand = 1.0 - smoothstep(-0.02, 0.20, height);
  sky += uTwilightColor * pow(sunSide, 2.2) * horizonBand * uTwilight * 0.6;

  // Weather flattens the whole dome towards a grey, never towards black.
  float luma = dot(sky, vec3(0.299, 0.587, 0.114));
  sky = mix(sky, vec3(luma) * vec3(0.94, 0.97, 1.0), uGrey * 0.85);
  sky *= 1.0 - uDim;

  float cloudAlpha = 0.0;
  // Clear skies carry no cloud noise at all: the field is the dome's most
  // expensive fragment work and clear weather is the common case.
  if (height > 0.0 && uCloud > 0.12) {
    // Offsetting the projection bounds its slope: dir is a per-vertex varying, and
    // an unbounded xz/height amplifies the chord error into straight-edged facets.
    vec2 plane = dir.xz / (height + 0.55) * 6.0;
    vec2 drift = vec2(uTime * 0.0045, uTime * 0.0018);
    vec2 q = plane + drift;
    // Thin clear-sky veils do not need the full warped field; keep the common
    // case cheap and reserve the five-sample cloud for real weather.
    float n;
    if (uCloud < 0.30) {
      n = valueNoise(q * 0.9 + 4.7) * 0.62 + valueNoise(q * 2.3 + 9.1) * 0.38;
    } else {
      // Domain warp: bends the remaining grid off its axis so no seam survives.
      vec2 warp = vec2(valueNoise(q * 0.55 + 11.3), valueNoise(q * 0.55 + 27.1)) - 0.5;
      n = cloudField(q + warp * 2.2);
    }
    float threshold = mix(0.80, 0.34, uCloud);
    float band = mix(0.26, 0.46, uCloud);
    // A wider fade keeps the stretched near-horizon plane out of the picture.
    float cover = smoothstep(0.08, 0.36, height);
    cloudAlpha = smoothstep(threshold, threshold + band, n) * cover;
    // Rain flattens the veil towards one grey sheet instead of blotches.
    float flatness = smoothstep(0.55, 1.0, uCloud);
    cloudAlpha = mix(cloudAlpha, cover * 0.88, flatness * 0.72);
    cloudAlpha *= mix(0.55, 0.78, uCloud);
    vec3 cloudDay = mix(vec3(1.0, 0.96, 0.90), vec3(0.55, 0.58, 0.60), uGrey);
    vec3 cloudColor = mix(cloudDay, vec3(0.012, 0.018, 0.030), uNight);
    cloudColor += uSunColor * uSunIntensity * 0.18 * pow(max(dot(dir, uSunDir), 0.0), 8.0);
    sky = mix(sky, cloudColor, cloudAlpha);
  }


  // Sun: a warm core inside a wide bloom that flattens and warms near the horizon.
  float cosSun = dot(dir, uSunDir);
  float sunUp = smoothstep(-0.02, 0.03, uSunDir.y);
  // The disc itself never sits below the horizon; the wider haze may still
  // bleed a little for twilight. Without this the disc can peek under the
  // floating island when the camera looks down at its edge.
  float sunBodyUp = smoothstep(0.0, 0.012, uSunDir.y);
  float sunHeight = clamp(uSunDir.y, 0.0, 1.0);
  float lowSun = 1.0 - smoothstep(0.06, 0.34, sunHeight);
  vec3 sunAxisUp = abs(uSunDir.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 sunRight = normalize(cross(sunAxisUp, uSunDir));
  vec3 sunUpAxis = cross(uSunDir, sunRight);
  vec2 sp = vec2(dot(dir, sunRight), dot(dir, sunUpAxis));
  float cloudVeil = 1.0 - clamp(cloudAlpha, 0.0, 1.0);
  cloudVeil *= cloudVeil;
  // The core keeps the warm end of the palette instead of clipping to white.
  vec3 sunCore = mix(uSunColor, uTwilightColor, 0.18 + 0.55 * lowSun);
  vec3 sunHalo = mix(uSunColor, uTwilightColor, 0.25 + 0.50 * lowSun);
  // Anisotropic gaussian: round and broad overhead, flat and amber at the horizon.
  float radiusX = mix(0.085, 0.110, lowSun);
  float radiusY = mix(0.085, 0.044, lowSun);
  float wide = exp(-(sp.x * sp.x) / (radiusX * radiusX) - (sp.y * sp.y) / (radiusY * radiusY));
  float halo = exp(-dot(sp, sp) / 0.0012);
  float strength = 0.30 + 0.70 * uSunIntensity;
  // The bloom mixes: adding warm light to a bright sky only clips back to white.
  float wash = clamp(wide * (0.34 + 0.40 * uSunIntensity) * cloudVeil, 0.0, 0.85) * sunUp;
  sky = mix(sky, sunHalo, wash);
  sky += vec3(1.0, 0.90, 0.74) * halo * 0.30 * strength * cloudVeil * sunUp;
  float sunDisc = smoothstep(cos(0.0130), cos(0.0090), cosSun) * sunBodyUp;
  sky = mix(sky, sunCore, sunDisc * 0.95 * cloudVeil);

  // Moon: a disc whose terminator is the ellipse of the phase angle. No branch:
  // a guarded block would print its own circular edge into the sky.
  float cosMoon = dot(dir, uMoonDir);
  float moonUp = smoothstep(-0.02, 0.04, uMoonDir.y);
  float moonBodyUp = smoothstep(0.0, 0.012, uMoonDir.y);
  vec3 upRef = abs(uMoonDir.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 moonRight = normalize(cross(upRef, uMoonDir));
  vec3 moonUpAxis = cross(uMoonDir, moonRight);
  vec2 local = vec2(dot(dir, moonRight), dot(dir, moonUpAxis)) / 0.0165;
  float body = 1.0 - smoothstep(0.90, 1.0, length(local));
  float illum = 0.5 - 0.5 * cos(TAU * uMoonPhase);
  float sx = 1.0 - 2.0 * illum;
  float ny = clamp(local.y, -1.0, 1.0);
  float terminator = sx * sqrt(max(1.0 - ny * ny, 0.0));
  float lit = smoothstep(terminator - 0.08, terminator + 0.08, local.x * uMoonFlip);
  float maria = 0.88 + 0.12 * valueNoise(local * 2.6 + 11.0);
  vec3 moonColor = vec3(0.98, 0.96, 0.90) * maria * (lit * 1.15 + (1.0 - lit) * 0.08);
  sky = mix(sky, moonColor, body * moonBodyUp * (1.0 - cloudAlpha * 0.75));
  sky += vec3(0.72, 0.80, 0.95) * pow(max(cosMoon, 0.0), 6000.0) * illum * moonBodyUp * 0.22 * (1.0 - cloudAlpha);

  // Stars sit behind the two discs: a star must never twinkle through the moon,
  // and the depth buffer already removes every star a roof or a tower covers.
  float starMask = uStar * smoothstep(0.01, 0.10, height) * (1.0 - cloudAlpha);
  starMask *= (1.0 - body * moonBodyUp) * (1.0 - sunDisc);
  if (starMask > 0.0005) {
    float starCos = cos(uStarRotation);
    float starSin = sin(uStarRotation);
    vec3 starDir = vec3(dir.x * starCos - dir.z * starSin, dir.y, dir.x * starSin + dir.z * starCos);
    sky += starField(starDir) * starMask;
  }

  gl_FragColor = vec4(skyInverseToneMap(clamp(sky, 0.0, 1.0)), 1.0);
  // Every uniform above is authored in sRGB and linearised on upload, so the
  // shader must hand linear light back to the renderer's output space; without
  // this chunk a midday zenith renders about 1.4 stops too dark.
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function createUniforms() {
  return {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
    uSunColor: { value: new THREE.Color(1, 1, 1) },
    // The golden hours own this hue; the disc colour is derived from the day curve.
    uTwilightColor: { value: authoredColor(DUSK_SUN) },
    uSeasonTint: { value: new THREE.Vector3(1, 1, 1) },
    uZenithDay: { value: authoredColor(PALETTE.zenithDay) },
    uHorizonDay: { value: authoredColor(PALETTE.horizonDay) },
    uZenithNight: { value: authoredColor(PALETTE.zenithNight) },
    uHorizonNight: { value: authoredColor(PALETTE.horizonNight) },
    uSunIntensity: { value: 0 },
    uMoonPhase: { value: 0 },
    uMoonFlip: { value: 1 },
    uNight: { value: 0 },
    uDay: { value: 1 },
    uTwilight: { value: 0 },
    uCloud: { value: 0 },
    uGrey: { value: 0 },
    uDim: { value: 0 },
    uStar: { value: 0 },
    uStarRotation: { value: 0 },
    uToneExposure: { value: 1 },
  uToneMode: { value: 0 },
  };
}

type SkyUniforms = ReturnType<typeof createUniforms>;

/**
 * The sky dome: one inverted sphere, one ShaderMaterial, one draw call. The
 * gradient, the sun, the moon, the stars and the cloud veil are all in the
 * fragment shader; the per-frame CPU work is the cloud clock and keeping the
 * dome centred on the camera.
 */
export function SkyDome({ minuteOfDay, dayOfYear, weather, season, moonPhase }: SkyDomeProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const debugClock = useRef(0);
  const uniforms = useMemo(createUniforms, []);
  const geometry = useMemo(
    () => new THREE.SphereGeometry(SKY_RADIUS, SKY_WIDTH_SEGMENTS, SKY_HEIGHT_SEGMENTS),
    [],
  );
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: VERTEX_SHADER,
        fragmentShader: FRAGMENT_SHADER,
        depthWrite: false,
        depthTest: true,
        side: THREE.BackSide,
        fog: false,
      }),
    [uniforms],
  );

  useEffect(
    () => () => {
      material.dispose();
      geometry.dispose();
    },
    [material, geometry],
  );

  useEffect(() => {
    applySolar(uniforms, solarState(minuteOfDay, dayOfYear, moonPhase), weather, season);
    uniforms.uStarRotation.value = (minuteOfDay / 1440) * Math.PI * 2;
  }, [uniforms, minuteOfDay, dayOfYear, weather, season, moonPhase]);

  useFrame((state, delta) => {
    // Clouds drift and stars twinkle; nothing is allocated here.
    uniforms.uTime.value += delta;
    // Keep the dome's inverse in step with the tone mapper that will undo it.
    uniforms.uToneExposure.value = state.gl.toneMappingExposure;
    uniforms.uToneMode.value = state.gl.toneMapping === THREE.AgXToneMapping ? 1 : 0;
    // The sky is a direction, not a place: keep the dome on the camera so an
    // off-centre welcome camera cannot bend every disc towards the origin.
    meshRef.current?.position.copy(state.camera.position);
    if (state.clock.elapsedTime - debugClock.current > 0.35) {
      debugClock.current = state.clock.elapsedTime;
      publishSkyDebug(state.camera, uniforms);
    }
  });

  return (
    // Drawn last among the opaque objects so the depth buffer rejects every
    // pixel the city already covers: the dome costs only what the sky occupies.
    <mesh ref={meshRef} geometry={geometry} material={material} frustumCulled={false} renderOrder={1000} />
  );
}

const debugPoint = new THREE.Vector3();
const debugForward = new THREE.Vector3();

/** Read-only QA seam: elevation, azimuth, horizon and frustum state for both discs. */
function publishSkyDebug(camera: THREE.Camera, uniforms: SkyUniforms): void {
  const read = (direction: THREE.Vector3) => {
    const elevationDeg = (Math.asin(Math.max(-1, Math.min(1, direction.y))) * 180) / Math.PI;
    const azimuthDeg = ((Math.atan2(direction.x, -direction.z) * 180) / Math.PI + 360) % 360;
    debugPoint.copy(camera.position).addScaledVector(direction, SKY_RADIUS).project(camera);
    return {
      elevationDeg: Number(elevationDeg.toFixed(2)),
      azimuthDeg: Number(azimuthDeg.toFixed(2)),
      aboveHorizon: direction.y >= 0,
      inFrustum:
        debugPoint.x >= -1 && debugPoint.x <= 1 &&
        debugPoint.y >= -1 && debugPoint.y <= 1 &&
        debugPoint.z >= -1 && debugPoint.z <= 1,
      ndc: [Number(debugPoint.x.toFixed(3)), Number(debugPoint.y.toFixed(3)), Number(debugPoint.z.toFixed(3))],
    };
  };
  camera.getWorldDirection(debugForward);
  const pitchDeg = (Math.asin(Math.max(-1, Math.min(1, -debugForward.y))) * 180) / Math.PI;
  const fov = camera instanceof THREE.PerspectiveCamera ? camera.fov : 45;
  (window as unknown as { __ltSkyDebug?: unknown }).__ltSkyDebug = {
    at: Date.now(),
    sun: read(uniforms.uSunDir.value),
    moon: read(uniforms.uMoonDir.value),
    camera: {
      position: camera.position.toArray().map((value) => Number(value.toFixed(2))),
      fov: Number(fov.toFixed(2)),
      pitchDeg: Number(pitchDeg.toFixed(2)),
      skyBandTopDeg: Number((fov / 2 - pitchDeg).toFixed(2)),
    },
  };
}

function applySolar(
  uniforms: SkyUniforms,
  state: SolarState,
  weather: WeatherType,
  season: Season,
): void {
  directionTo(state.sunAzimuthDeg, state.sunElevationDeg, uniforms.uSunDir.value);
  directionTo(state.moonAzimuthDeg, state.moonElevationDeg, uniforms.uMoonDir.value);
  writeColor(uniforms.uSunColor.value, state.sunColor);

  // Warmest while the sun straddles the horizon, gone once it is far above or below.
  uniforms.uTwilight.value =
    (1 - smoothstep(0, 8, state.sunElevationDeg)) * smoothstep(-22, -6, state.sunElevationDeg);
  uniforms.uSunIntensity.value = state.sunIntensity;
  uniforms.uNight.value = state.nightFactor;
  // Same ramp WeatherRig uses for the key light: the sky and the town dim together.
  uniforms.uDay.value = THREE.MathUtils.smoothstep(state.sunElevationDeg, -7, 5);

  const sky = WEATHER_SKY[weather];
  uniforms.uCloud.value = sky.cloud;
  uniforms.uGrey.value = sky.grey;
  uniforms.uDim.value = sky.dim;
  uniforms.uStar.value = clamp01((1 - sky.cloud) * state.starFactor * 1.15);

  uniforms.uMoonPhase.value = state.moonPhase;
  // Waxing lights the eastern limb, waning the western one: mirrored terminator.
  // moonRight points to screen-left (screen right is dir × up), so the waxing
  // crescent must be mirrored onto the right limb and the waning one onto the left.
  uniforms.uMoonFlip.value = state.moonPhase < 0.5 ? -1 : 1;

  const tint = SEASON_SKY_TINT[season];
  uniforms.uSeasonTint.value.set(tint[0], tint[1], tint[2]);
}

/** Azimuth 0 = north, 90 = east; +Z is south, so north is -Z. */
function directionTo(azimuthDeg: number, elevationDeg: number, target: THREE.Vector3): THREE.Vector3 {
  const azimuth = (azimuthDeg * Math.PI) / 180;
  const elevation = (elevationDeg * Math.PI) / 180;
  const cosElevation = Math.cos(elevation);
  return target.set(
    Math.sin(azimuth) * cosElevation,
    Math.sin(elevation),
    -Math.cos(azimuth) * cosElevation,
  );
}

function authoredColor(hex: string): THREE.Color {
  const color = new THREE.Color();
  writeColor(color, hex);
  return color;
}

/** Authored sRGB bytes, converted once into working space so the output encoding restores them. */
function writeColor(target: THREE.Color, hex: string): void {
  const value = Number.parseInt(hex.slice(1), 16);
  target.setRGB(
    ((value >> 16) & 255) / 255,
    ((value >> 8) & 255) / 255,
    (value & 255) / 255,
    THREE.SRGBColorSpace,
  );
}

function smoothstep(low: number, high: number, value: number): number {
  const t = clamp01((value - low) / (high - low));
  return t * t * (3 - 2 * t);
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}
