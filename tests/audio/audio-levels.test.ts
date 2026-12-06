import { describe, expect, it } from "vitest";
import { busLevel, DEFAULT_AUDIO_SETTINGS, masterGain } from "../../src/audio/audio-types";

describe("audio level chain", () => {
  it("applies the master gain once, not inside the bus level", () => {
    const half = { ...DEFAULT_AUDIO_SETTINGS, master: 0.5 };
    expect(masterGain(half)).toBe(0.5);
    expect(busLevel(half, "bgm")).toBe(DEFAULT_AUDIO_SETTINGS.bgm);
    expect(busLevel(half, "city")).toBe(DEFAULT_AUDIO_SETTINGS.city);
    expect(masterGain(half) * busLevel(half, "bgm")).toBeCloseTo(0.5 * DEFAULT_AUDIO_SETTINGS.bgm, 6);
  });

  it("routes weather through the ambience slider and silences the master on mute", () => {
    const quiet = { ...DEFAULT_AUDIO_SETTINGS, ambience: 0.2 };
    expect(busLevel(quiet, "weather")).toBe(0.2);
    expect(busLevel(quiet, "ambience")).toBe(0.2);
    expect(masterGain({ ...DEFAULT_AUDIO_SETTINGS, muted: true })).toBe(0);
    expect(masterGain({ ...DEFAULT_AUDIO_SETTINGS, mode: "muted" })).toBe(0);
  });
});