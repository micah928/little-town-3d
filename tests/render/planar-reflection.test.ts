import { describe, expect, it } from "vitest";
import { planarReflectionEnabled } from "../../src/render/water/planar-reflection";

describe("planar reflection experiment", () => {
  it("is off unless ?reflect=planar is explicit", () => {
    expect(planarReflectionEnabled("")).toBe(false);
    expect(planarReflectionEnabled("?seed=4242&reflect=off")).toBe(false);
    expect(planarReflectionEnabled("?reflect=0")).toBe(false);
  });

  it("accepts the documented opt-in spellings", () => {
    expect(planarReflectionEnabled("?reflect=planar")).toBe(true);
    expect(planarReflectionEnabled("?reflect=1")).toBe(true);
    expect(planarReflectionEnabled("?reflect=true")).toBe(true);
  });
});
