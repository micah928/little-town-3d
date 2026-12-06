import { describe, expect, it } from "vitest";
import { mediaElementPlayback } from "../../src/audio/AudioManager";

describe("mediaElementPlayback", () => {
  it("bypasses the graph for a double-clicked build", () => {
    expect(mediaElementPlayback("file:")).toBe(true);
  });

  it("keeps the graph whenever the page has a real origin", () => {
    expect(mediaElementPlayback("http:")).toBe(false);
    expect(mediaElementPlayback("https:")).toBe(false);
  });

  it("defaults to the graph outside a browser", () => {
    expect(mediaElementPlayback()).toBe(false);
  });
});
