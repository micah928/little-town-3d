import { describe, expect, it } from "vitest";
import { AUDIO_ASSETS, AMBIENCE_GROUPS, AUDIO_MANIFEST_VERSION, MUSIC_ASSETS, getAudioAsset } from "../../src/audio/audio-manifest";

describe("audio manifest", () => {
  it("ships the twelve delivered tracks and twenty-four ambience groups", () => {
    expect(AUDIO_MANIFEST_VERSION).toBe("2.0.0");
    expect(MUSIC_ASSETS).toHaveLength(12);
    expect(AMBIENCE_GROUPS).toHaveLength(24);
    expect(AUDIO_ASSETS).toHaveLength(39);
    const ids = AUDIO_ASSETS.map((asset) => asset.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const asset of AUDIO_ASSETS) {
      expect(asset.path.startsWith("/"), asset.id).toBe(false);
      expect(asset.path, asset.id).toMatch(/\.mp3$/);
      expect(asset.format, asset.id).toBe("mp3");
      expect(asset.bytes, asset.id).toBeGreaterThan(0);
      expect(asset.duration, asset.id).toBeGreaterThan(0);
      expect(asset.sha256, asset.id).toMatch(/^[a-f0-9]{64}$/);
      expect(asset.license, asset.id).toBe("user-provided");
      expect(asset.enabled, asset.id).toBe(true);
      expect(getAudioAsset(asset.id)).toBe(asset);
    }
  });

  it("gives every catalogue slot to a distinct delivered recording", () => {
    const catalogue = MUSIC_ASSETS.filter((asset) => asset.catalogNo !== null);
    expect(catalogue.map((asset) => asset.catalogNo)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(catalogue.map((asset) => asset.id)).toEqual(Array.from({ length: 12 }, (_, index) => "music-" + String(index + 1).padStart(2, "0")));
    expect(getAudioAsset("music-01")?.title).toBe("东京晓市");
    expect(getAudioAsset("music-04")?.title).toBe("东京梦华");
  });

  it("keeps every ambience file inside exactly one of the twenty-four groups", () => {
    const seen = new Map<string, string>();
    for (const group of AMBIENCE_GROUPS) {
      expect(group.files.length, group.id).toBeGreaterThan(0);
      for (const file of group.files) {
        expect(seen.has(file), file).toBe(false);
        seen.set(file, group.id);
        const asset = getAudioAsset(file);
        expect(asset, file).toBeDefined();
        expect(asset?.type).toBe("ambience");
        expect(asset?.group).toBe(group.id);
        expect(asset?.category).toBe(group.category);
        expect(asset?.bus).toBe(group.bus);
      }
    }
    expect(seen.size).toBe(27);
  });

  it("marks loops and one-shots, with concurrency limits on loud events", () => {
    for (const asset of AUDIO_ASSETS.filter((entry) => entry.type === "ambience")) {
      if (asset.loop) expect(asset.loopEnd, asset.id).toBeGreaterThan(0);
      if (asset.oneShot) expect(asset.maxConcurrent, asset.id).toBeGreaterThan(0);
    }
    const drums = getAudioAsset("amb-festival-drums");
    expect(drums?.loop).toBe(true);
    const bell = getAudioAsset("amb-temple-bell");
    expect(bell?.oneShot).toBe(true);
    expect(bell?.cooldown).toBeGreaterThan(0);
    const oar = getAudioAsset("amb-boat-oar");
    expect(oar?.loop).toBe(true);
    expect(oar?.oneShot).toBe(false);
    expect(AMBIENCE_GROUPS.find((group) => group.id === "group-boat-oar")?.loop).toBe(true);
    expect(getAudioAsset("amb-distant-firework")?.spatial.maxDistance).toBeGreaterThan(getAudioAsset("amb-firework-burst")?.spatial.maxDistance ?? 0);
  });
});