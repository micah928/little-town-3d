/**
 * The one analytic wave field. The water shader and the buoyancy sampling read the
 * same table, the same state and the same formula - the GLSL is generated from the
 * numbers below, so the surface you see is the surface the boat floats on.
 *
 * This is a visual wave field plus a buoyancy approximation. It is not a
 * Navier-Stokes solve and must never be described as one.
 */

import { BRIDGEHEAD_ENVIRONMENT, BRIDGEHEAD_LAYOUT } from "./bridgehead-config";

export interface WaveComponent {
  /** Metres. */
  readonly amplitude: number;
  /** Metres between crests. */
  readonly wavelength: number;
  /** Unit direction in XZ; the base waves travel with the river. */
  readonly dirX: number;
  readonly dirZ: number;
  /** Radians. */
  readonly phase: number;
  /** Radians per second of the wave itself, before the current is added. */
  readonly baseOmega: number;
}

/** Three river waves, all travelling downstream towards +X. */
export const RIVER_WAVES: readonly WaveComponent[] = [
  { amplitude: 0.045, wavelength: 5.4, dirX: 1, dirZ: 0, phase: 0, baseOmega: 1.05 },
  { amplitude: 0.026, wavelength: 3.1, dirX: 0.966, dirZ: 0.259, phase: 1.7, baseOmega: 1.62 },
  { amplitude: 0.018, wavelength: 7.8, dirX: 0.988, dirZ: -0.155, phase: 3.1, baseOmega: 0.78 },
];

export interface WindWaveComponent {
  /** Metres at full wind strength; scaled linearly by the wind field. */
  readonly amplitudeAtFullWind: number;
  readonly wavelength: number;
  readonly baseOmega: number;
  readonly phase: number;
  /** Degrees this component is rotated off the wind direction, which makes chop. */
  readonly angleDeg: number;
}

/** Wind waves follow the wind; the second component crosses it to break up the pattern. */
export const WIND_WAVES: readonly WindWaveComponent[] = [
  { amplitudeAtFullWind: 0.085, wavelength: 2.6, baseOmega: 2.4, phase: 0.6, angleDeg: 0 },
  { amplitudeAtFullWind: 0.042, wavelength: 1.15, baseOmega: 3.6, phase: 2.2, angleDeg: 38 },
];

export interface WaterFieldState {
  readonly levelY: number;
  flowDirX: number;
  flowDirZ: number;
  flowSpeed: number;
  windDirX: number;
  windDirZ: number;
  windStrength: number;
  windEnabled: boolean;
  /** Seconds since the field started; frozen while the simulation is paused. */
  time: number;
}

export interface WaterGradient {
  readonly x: number;
  readonly z: number;
}

export function createWaterFieldState(): WaterFieldState {
  const env = BRIDGEHEAD_ENVIRONMENT;
  return {
    levelY: BRIDGEHEAD_LAYOUT.waterLevelY,
    flowDirX: env.flowDirX,
    flowDirZ: env.flowDirZ,
    flowSpeed: env.flowSpeed,
    windDirX: env.windDirX,
    windDirZ: env.windDirZ,
    windStrength: env.windEnabled ? env.windStrength : 0,
    windEnabled: env.windEnabled,
    time: 0,
  };
}

function normalize(x: number, z: number): { x: number; z: number } {
  const length = Math.hypot(x, z);
  if (length < 1e-6) return { x: 0, z: 0 };
  return { x: x / length, z: z / length };
}

export function rotateDirection(dirX: number, dirZ: number, angleDeg: number): { x: number; z: number } {
  const angle = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return { x: dirX * cos - dirZ * sin, z: dirX * sin + dirZ * cos };
}

/** Effective angular speed of one component: its own plus the current advection. */
export function waveOmega(
  dirX: number,
  dirZ: number,
  wavelength: number,
  baseOmega: number,
  state: WaterFieldState,
): number {
  const k = (Math.PI * 2) / wavelength;
  return baseOmega + k * (dirX * state.flowDirX + dirZ * state.flowDirZ) * state.flowSpeed;
}

/** Unit direction of one wind wave, or null when the wind is off. */
export function windWaveDirection(state: WaterFieldState, wave: WindWaveComponent): { x: number; z: number } | null {
  if (!state.windEnabled || state.windStrength <= 0) return null;
  const wind = normalize(state.windDirX, state.windDirZ);
  if (wind.x === 0 && wind.z === 0) return null;
  return rotateDirection(wind.x, wind.z, wave.angleDeg);
}

/** Analytic water height at a world XZ position and time. */
export function sampleWaterHeight(
  x: number,
  z: number,
  state: WaterFieldState,
  time: number = state.time,
): number {
  let height = state.levelY;
  for (const wave of RIVER_WAVES) {
    const k = (Math.PI * 2) / wave.wavelength;
    const omega = waveOmega(wave.dirX, wave.dirZ, wave.wavelength, wave.baseOmega, state);
    height += wave.amplitude * Math.sin(k * (wave.dirX * x + wave.dirZ * z) - omega * time + wave.phase);
  }
  for (const wave of WIND_WAVES) {
    const direction = windWaveDirection(state, wave);
    if (!direction) continue;
    const k = (Math.PI * 2) / wave.wavelength;
    const omega = waveOmega(direction.x, direction.z, wave.wavelength, wave.baseOmega, state);
    const amplitude = wave.amplitudeAtFullWind * state.windStrength;
    height += amplitude * Math.sin(k * (direction.x * x + direction.z * z) - omega * time + wave.phase);
  }
  return height;
}

/** Analytic surface slope d(height)/d(x,z); the shader normal and the tests use it. */
export function sampleWaterGradient(
  x: number,
  z: number,
  state: WaterFieldState,
  time: number = state.time,
): WaterGradient {
  let gx = 0;
  let gz = 0;
  for (const wave of RIVER_WAVES) {
    const k = (Math.PI * 2) / wave.wavelength;
    const omega = waveOmega(wave.dirX, wave.dirZ, wave.wavelength, wave.baseOmega, state);
    const slope = wave.amplitude * k * Math.cos(k * (wave.dirX * x + wave.dirZ * z) - omega * time + wave.phase);
    gx += slope * wave.dirX;
    gz += slope * wave.dirZ;
  }
  for (const wave of WIND_WAVES) {
    const direction = windWaveDirection(state, wave);
    if (!direction) continue;
    const k = (Math.PI * 2) / wave.wavelength;
    const omega = waveOmega(direction.x, direction.z, wave.wavelength, wave.baseOmega, state);
    const amplitude = wave.amplitudeAtFullWind * state.windStrength;
    const slope = amplitude * k * Math.cos(k * (direction.x * x + direction.z * z) - omega * time + wave.phase);
    gx += slope * direction.x;
    gz += slope * direction.z;
  }
  return { x: gx, z: gz };
}

/** Surface velocity of the river itself (no orbital motion), used for hull drag. */
export function sampleCurrentVelocity(state: WaterFieldState): { x: number; z: number } {
  return { x: state.flowDirX * state.flowSpeed, z: state.flowDirZ * state.flowSpeed };
}

export function sampleWindForceDirection(state: WaterFieldState): { x: number; z: number } {
  if (!state.windEnabled || state.windStrength <= 0) return { x: 0, z: 0 };
  return normalize(state.windDirX, state.windDirZ);
}

const glslNumber = (value: number): string => {
  const text = value.toFixed(6);
  return text.includes(".") ? text : text + ".0";
};

/**
 * GLSL twin of sampleWaterHeight()/sampleWaterGradient(). Generated from the same
 * two tables, so a change to a wave number cannot drift away from the float the
 * boat feels. Callers get bridgeheadWaterHeight(p) and bridgeheadWaterGradient(p).
 */
export function buildWaterFieldGlsl(): string {
  const lines: string[] = [];
  lines.push("float bridgeheadWave(vec2 p, vec2 dir, float k, float amp, float baseOmega, float phase) {");
  lines.push("  float omega = baseOmega + k * dot(dir, uFlowDir) * uFlowSpeed;");
  lines.push("  return amp * sin(k * dot(dir, p) - omega * uTime + phase);");
  lines.push("}");
  lines.push("float bridgeheadWaveGradient(vec2 p, vec2 dir, float k, float amp, float baseOmega, float phase) {");
  lines.push("  float omega = baseOmega + k * dot(dir, uFlowDir) * uFlowSpeed;");
  lines.push("  return amp * k * cos(k * dot(dir, p) - omega * uTime + phase);");
  lines.push("}");
  lines.push("vec2 bridgeheadRotate(vec2 dir, float degrees) {");
  lines.push("  float a = radians(degrees);");
  lines.push("  float c = cos(a);");
  lines.push("  float s = sin(a);");
  lines.push("  return vec2(dir.x * c - dir.y * s, dir.x * s + dir.y * c);");
  lines.push("}");
  lines.push("void bridgeheadWaterTerms(vec2 p, out float height, out vec2 gradient) {");
  lines.push("  height = uWaterLevel;");
  lines.push("  gradient = vec2(0.0);");
  lines.push("  float slope;");
  for (const wave of RIVER_WAVES) {
    const k = (Math.PI * 2) / wave.wavelength;
    const dir = "vec2(" + glslNumber(wave.dirX) + ", " + glslNumber(wave.dirZ) + ")";
    const args = [
      "p",
      dir,
      glslNumber(k),
      glslNumber(wave.amplitude),
      glslNumber(wave.baseOmega),
      glslNumber(wave.phase),
    ].join(", ");
    lines.push("  height += bridgeheadWave(" + args + ");");
    lines.push("  slope = bridgeheadWaveGradient(" + args + ");");
    lines.push("  gradient += " + dir + " * slope;");
  }
  lines.push("  vec2 windDir = normalize(uWindDir);");
  lines.push("  if (uWindStrength > 0.0) {");
  for (const wave of WIND_WAVES) {
    const k = (Math.PI * 2) / wave.wavelength;
    const dir = "bridgeheadRotate(windDir, " + glslNumber(wave.angleDeg) + ")";
    const args = [
      "p",
      dir,
      glslNumber(k),
      glslNumber(wave.amplitudeAtFullWind) + " * uWindStrength",
      glslNumber(wave.baseOmega),
      glslNumber(wave.phase),
    ].join(", ");
    lines.push("    height += bridgeheadWave(" + args + ");");
    lines.push("    slope = bridgeheadWaveGradient(" + args + ");");
    lines.push("    gradient += " + dir + " * slope;");
  }
  lines.push("  }");
  lines.push("}");
  lines.push("float bridgeheadWaterHeight(vec2 p) {");
  lines.push("  float h;");
  lines.push("  vec2 g;");
  lines.push("  bridgeheadWaterTerms(p, h, g);");
  lines.push("  return h;");
  lines.push("}");
  lines.push("vec2 bridgeheadWaterGradient(vec2 p) {");
  lines.push("  float h;");
  lines.push("  vec2 g;");
  lines.push("  bridgeheadWaterTerms(p, h, g);");
  lines.push("  return g;");
  lines.push("}");
  return lines.join("\n");
}
