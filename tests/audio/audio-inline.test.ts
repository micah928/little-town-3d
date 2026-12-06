import { afterEach, describe, expect, it, vi } from "vitest";
import { audioUrl } from "../../src/audio/AudioManager";

function stubDocument(blocks: Record<string, { textContent: string }>) {
  vi.stubGlobal("document", {
    baseURI: "file:///C:/little-town/index.html",
    getElementById: (id: string) => blocks[id] ?? null,
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  delete (globalThis as { __LT_AUDIO_INLINE__?: Record<string, string> }).__LT_AUDIO_INLINE__;
});

describe("audioUrl with a single-file inline map", () => {
  it("returns a data URI once and drops the DOM copy", () => {
    const block = { textContent: "QUJD" };
    stubDocument({ "lt-audio-inline-1": block });
    (globalThis as { __LT_AUDIO_INLINE__?: Record<string, string> }).__LT_AUDIO_INLINE__ = {
      "ambience/market/inline-once.mp3": "lt-audio-inline-1",
    };
    expect(audioUrl("ambience/market/inline-once.mp3")).toBe("data:audio/mpeg;base64,QUJD");
    expect(block.textContent).toBe("");
  });

  it("keeps the resolved data URI when the same asset is requested again", () => {
    const block = { textContent: "REVG" };
    stubDocument({ "lt-audio-inline-2": block });
    (globalThis as { __LT_AUDIO_INLINE__?: Record<string, string> }).__LT_AUDIO_INLINE__ = {
      "ambience/market/inline-twice.mp3": "lt-audio-inline-2",
    };
    const first = audioUrl("ambience/market/inline-twice.mp3");
    expect(first).toBe("data:audio/mpeg;base64,REVG");
    expect(audioUrl("ambience/market/inline-twice.mp3")).toBe(first);
  });

  it("falls back to the relative audio folder for a path outside the map", () => {
    stubDocument({});
    (globalThis as { __LT_AUDIO_INLINE__?: Record<string, string> }).__LT_AUDIO_INLINE__ = {};
    expect(audioUrl("music/city/fallback.mp3")).toBe(
      "file:///C:/little-town/audio/music/city/fallback.mp3",
    );
  });

  it("uses the relative folder when no single-file map is present", () => {
    stubDocument({});
    expect(audioUrl("ambience/river/plain.mp3")).toBe(
      "file:///C:/little-town/audio/ambience/river/plain.mp3",
    );
  });
});