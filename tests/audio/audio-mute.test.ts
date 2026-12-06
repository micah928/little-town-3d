import { describe, expect, it } from "vitest";
import { allowsEffects, DEFAULT_AUDIO_SETTINGS, effectiveMuted, masterGain, withMode, withMuted } from "../../src/audio/audio-types";

describe("masterGain", () => {
  it("uses the user volume while audible", () => {
    expect(masterGain({ ...DEFAULT_AUDIO_SETTINGS, master: 0.55 })).toBeCloseTo(0.55);
  });

  it("closes the master bus for both mute switches", () => {
    expect(masterGain({ ...DEFAULT_AUDIO_SETTINGS, master: 0.55, muted: true })).toBe(0);
    expect(masterGain({ ...DEFAULT_AUDIO_SETTINGS, master: 0.55, mode: "muted" })).toBe(0);
  });
});

describe("allowsEffects", () => {
  it("keeps one-shot city cues out of the score-only mode", () => {
    expect(allowsEffects(DEFAULT_AUDIO_SETTINGS)).toBe(true);
    expect(allowsEffects({ ...DEFAULT_AUDIO_SETTINGS, mode: "ambience" })).toBe(true);
    expect(allowsEffects({ ...DEFAULT_AUDIO_SETTINGS, mode: "music" })).toBe(false);
    expect(allowsEffects({ ...DEFAULT_AUDIO_SETTINGS, muted: true })).toBe(false);
  });
});

describe("withMode", () => {
  it("carries the mute flag only into the muted mode", () => {
    const muted = withMode(DEFAULT_AUDIO_SETTINGS, "muted");
    expect(muted.mode).toBe("muted");
    expect(effectiveMuted(muted)).toBe(true);
    const ambience = withMode(muted, "ambience");
    expect(ambience.muted).toBe(false);
    expect(effectiveMuted(ambience)).toBe(false);
  });
});

describe("withMuted", () => {
  it("leaves the muted mode when the user unmutes", () => {
    const muted = withMode(DEFAULT_AUDIO_SETTINGS, "muted");
    const restored = withMuted(muted, false);
    expect(restored.mode).toBe("auto");
    expect(effectiveMuted(restored)).toBe(false);
  });

  it("keeps the chosen mode while muting", () => {
    const quiet = withMuted({ ...DEFAULT_AUDIO_SETTINGS, mode: "ambience" }, true);
    expect(quiet.mode).toBe("ambience");
    expect(quiet.muted).toBe(true);
    expect(effectiveMuted(quiet)).toBe(true);
  });
});
