import { describe, expect, it } from "vitest";
import { DEFAULT_SHADOW_RANGE, readShadowRange } from "../../src/render/scene/shadow-range";

describe("readShadowRange", () => {
  it("defaults to the near-only cut-off", () => {
    expect(readShadowRange("")).toBe(DEFAULT_SHADOW_RANGE);
  });

  it("reads an explicit metre range", () => {
    expect(readShadowRange("?shadowRange=150")).toBe(150);
  });

  it("treats 0 and garbage as unlimited", () => {
    expect(readShadowRange("?shadowRange=0")).toBe(0);
    expect(readShadowRange("?shadowRange=-4")).toBe(0);
    expect(readShadowRange("?shadowRange=abc")).toBe(0);
  });
});