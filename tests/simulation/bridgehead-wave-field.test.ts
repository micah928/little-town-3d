import { describe, expect, it } from "vitest";
import {
  buildWaterFieldGlsl,
  createWaterFieldState,
  RIVER_WAVES,
  sampleWaterGradient,
  sampleWaterHeight,
  WIND_WAVES,
  type WaterFieldState,
} from "../../src/simulation/bridgehead-physics/wave-field";

function windOff(): WaterFieldState {
  const state = createWaterFieldState();
  state.windEnabled = false;
  state.windStrength = 0;
  state.time = 3.7;
  return state;
}

function windOn(strength = 0.25): WaterFieldState {
  const state = createWaterFieldState();
  state.windEnabled = true;
  state.windStrength = strength;
  state.time = 3.7;
  return state;
}

describe("bridgehead wave field", () => {
  it("keeps height inside the sum of all amplitudes", () => {
    const state = windOn(1);
    const bound =
      state.levelY +
      RIVER_WAVES.reduce((sum, wave) => sum + wave.amplitude, 0) +
      WIND_WAVES.reduce((sum, wave) => sum + wave.amplitudeAtFullWind, 0);
    for (let i = 0; i < 40; i += 1) {
      const height = sampleWaterHeight(i * 0.37 - 6, i * 0.21 + 4, state);
      expect(height).toBeGreaterThan(state.levelY - (bound - state.levelY) - 1e-9);
      expect(height).toBeLessThan(bound + 1e-9);
    }
  });

  it("matches sampleWaterGradient against a central difference of the height", () => {
    const e = 0.01;
    for (const state of [windOff(), windOn(0.25), windOn(1)]) {
      for (let i = 0; i < 12; i += 1) {
        const x = i * 0.9 - 5;
        const z = i * 0.55 + 3;
        const gradient = sampleWaterGradient(x, z, state);
        const dx = (sampleWaterHeight(x + e, z, state) - sampleWaterHeight(x - e, z, state)) / (2 * e);
        const dz = (sampleWaterHeight(x, z + e, state) - sampleWaterHeight(x, z - e, state)) / (2 * e);
        expect(Math.abs(gradient.x - dx)).toBeLessThan(0.01);
        expect(Math.abs(gradient.z - dz)).toBeLessThan(0.01);
      }
    }
  });

  it("adds wind chop on top of the river waves and removes it when the wind is off", () => {
    const still = windOff();
    const breezy = windOn(1);
    let stillRange = 0;
    let breezyRange = 0;
    let stillHeight = 0;
    let breezyHeight = 0;
    let stillCount = 0;
    let breezyCount = 0;
    let minStill = Number.POSITIVE_INFINITY;
    let maxStill = Number.NEGATIVE_INFINITY;
    let minBreezy = Number.POSITIVE_INFINITY;
    let maxBreezy = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < 200; i += 1) {
      const x = (i % 20) * 0.31;
      const z = Math.floor(i / 20) * 0.29 + 6;
      const a = sampleWaterHeight(x, z, still);
      const b = sampleWaterHeight(x, z, breezy);
      minStill = Math.min(minStill, a);
      maxStill = Math.max(maxStill, a);
      minBreezy = Math.min(minBreezy, b);
      maxBreezy = Math.max(maxBreezy, b);
      stillHeight += a;
      breezyHeight += b;
      stillCount += 1;
      breezyCount += 1;
    }
    stillRange = maxStill - minStill;
    breezyRange = maxBreezy - minBreezy;
    expect(breezyRange).toBeGreaterThan(stillRange * 1.5);
    const stillMean = stillHeight / stillCount;
    const breezyMean = breezyHeight / breezyCount;
    expect(Math.abs(breezyMean - stillMean)).toBeLessThan(0.02);
  });

  it("rotates the chop with the wind direction", () => {
    const along = windOn(1);
    const reversed = windOn(1);
    reversed.windDirX = -1;
    reversed.windDirZ = 0;
    along.windDirX = 1;
    along.windDirZ = 0;
    // At the same point the dominant wind-wave slope must flip with the wind.
    const a = sampleWaterGradient(4, 8, along);
    const b = sampleWaterGradient(4, 8, reversed);
    expect(Math.sign(a.x)).not.toBe(Math.sign(b.x));
    expect(Math.abs(a.x - b.x)).toBeGreaterThan(0.05);
  });

  it("generates GLSL for every wave and gates the wind on the uniform", () => {
    const glsl = buildWaterFieldGlsl();
    const accumulations = glsl.match(/gradient \+= /g) ?? [];
    expect(accumulations).toHaveLength(RIVER_WAVES.length + WIND_WAVES.length);
    expect(glsl).toContain("if (uWindStrength > 0.0)");
    expect(glsl).toContain("0.085000");
    expect(glsl).toContain("0.042000");
    expect(glsl).toContain("bridgeheadRotate(windDir, 38.000000)");
    expect(glsl).toContain("float bridgeheadWaterHeight(vec2 p)");
    expect(glsl).toContain("vec2 bridgeheadWaterGradient(vec2 p)");
  });
});
