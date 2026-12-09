import { describe, expect, it } from "vitest";
import { planarReflectionEnabled } from "../../src/render/water/planar-reflection";

describe("planar reflection", () => {
  // Lesson 7 made reflections the default: without them the river reads as a
  // flat grey sheet. The switch is now the opt-out, not the opt-in.
  it("is on by default", () => {
    expect(planarReflectionEnabled("")).toBe(true);
    expect(planarReflectionEnabled("?seed=4242")).toBe(true);
  });

  it("can be switched off for low-end profiles", () => {
    expect(planarReflectionEnabled("?reflect=off")).toBe(false);
    expect(planarReflectionEnabled("?reflect=0")).toBe(false);
    expect(planarReflectionEnabled("?reflect=false")).toBe(false);
  });

  it("still accepts the old explicit spellings", () => {
    expect(planarReflectionEnabled("?reflect=planar")).toBe(true);
    expect(planarReflectionEnabled("?reflect=1")).toBe(true);
    expect(planarReflectionEnabled("?reflect=true")).toBe(true);
  });
});