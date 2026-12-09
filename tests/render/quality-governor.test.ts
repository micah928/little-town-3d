import { describe, expect, it } from "vitest";
import { DEFAULT_GOVERNOR, governorStep, readGovernorOptions } from "../../src/render/quality-governor";

const slow = DEFAULT_GOVERNOR.downMs + 10;
const fast = DEFAULT_GOVERNOR.upMs - 5;

describe("governorStep", () => {
  it("needs two slow windows before dropping, not one", () => {
    const first = governorStep({ tier: "high", streak: 0 }, slow);
    expect(first).toEqual({ tier: "high", streak: 1 });
    expect(governorStep(first, slow)).toEqual({ tier: "low", streak: 0 });
  });

  it("forgets a slow window as soon as one is comfortable", () => {
    const first = governorStep({ tier: "high", streak: 0 }, slow);
    expect(governorStep(first, fast)).toEqual({ tier: "high", streak: 0 });
  });

  it("climbs back only after a long comfortable run", () => {
    let state = { tier: "low", streak: 0 } as const;
    let tier = "low";
    for (let window = 0; window < DEFAULT_GOVERNOR.ups; window += 1) {
      state = governorStep(state, fast) as typeof state;
      tier = state.tier;
      if (window < DEFAULT_GOVERNOR.ups - 1) expect(tier).toBe("low");
    }
    expect(tier).toBe("high");
  });

  it("stays low while the frame time is merely mediocre", () => {
    const mid = (DEFAULT_GOVERNOR.upMs + DEFAULT_GOVERNOR.downMs) / 2;
    expect(governorStep({ tier: "low", streak: 4 }, mid)).toEqual({ tier: "low", streak: 0 });
  });
});

describe("readGovernorOptions", () => {
  it("defaults to the shipped thresholds", () => {
    expect(readGovernorOptions("")).toEqual(DEFAULT_GOVERNOR);
  });

  it("derives thresholds from a target fps", () => {
    const options = readGovernorOptions("?adaptiveFps=120");
    expect(options.downMs).toBeCloseTo((1000 / 120) * 0.9, 5);
    expect(options.upMs).toBeCloseTo((1000 / 120) * 0.55, 5);
  });

  it("ignores garbage", () => {
    expect(readGovernorOptions("?adaptiveFps=abc")).toEqual(DEFAULT_GOVERNOR);
  });
});