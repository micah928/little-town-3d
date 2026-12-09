import { describe, expect, it } from "vitest";
import { defaultBloomScale, defaultFoam, defaultMsaa, defaultPlanarReflection, readQuality } from "../../src/render/quality";

describe("quality profile", () => {
  it("defaults to high when no profile is asked for", () => {
    expect(readQuality("")).toBe("high");
    expect(readQuality("?at=22:00")).toBe("high");
  });

  it("accepts the documented spellings", () => {
    expect(readQuality("?quality=low")).toBe("low");
    expect(readQuality("?quality=medium")).toBe("medium");
    expect(readQuality("?quality=high")).toBe("high");
    expect(readQuality("?quality=mid")).toBe("medium");
  });

  it("falls back to high for unknown values", () => {
    expect(readQuality("?quality=ultra")).toBe("high");
  });

  it("trades the expensive passes away on low", () => {
    expect(defaultPlanarReflection("low")).toBe(false);
    expect(defaultPlanarReflection("high")).toBe(true);
    expect(defaultFoam("low")).toBe(false);
    expect(defaultFoam("medium")).toBe(true);
    expect(defaultBloomScale("low")).toBeLessThan(defaultBloomScale("high"));
    expect(defaultMsaa("low")).toBeLessThan(defaultMsaa("high"));
  });
});