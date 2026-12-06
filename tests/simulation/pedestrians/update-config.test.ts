import { describe, expect, it } from "vitest";
import {
  bandFor,
  intervalFor,
  DEFAULT_MOBILITY_BANDS,
  DEFAULT_SIMULATION_UPDATE,
} from "../../../src/simulation/pedestrians/update-config";

describe("simulation update bands", () => {
  it("splits the world into near, mid and far from the focus", () => {
    expect(bandFor(0)).toBe("near");
    expect(bandFor(DEFAULT_MOBILITY_BANDS.nearRadius)).toBe("near");
    expect(bandFor(DEFAULT_MOBILITY_BANDS.nearRadius + 0.5)).toBe("mid");
    expect(bandFor(DEFAULT_MOBILITY_BANDS.midRadius)).toBe("mid");
    expect(bandFor(DEFAULT_MOBILITY_BANDS.midRadius + 0.5)).toBe("far");
  });

  it("honours custom band radii", () => {
    const bands = { nearRadius: 10, midRadius: 20 };
    expect(bandFor(9, bands)).toBe("near");
    expect(bandFor(15, bands)).toBe("mid");
    expect(bandFor(25, bands)).toBe("far");
  });

  it("updates the near band most often and the far band least", () => {
    expect(intervalFor("near")).toBe(DEFAULT_SIMULATION_UPDATE.nearUpdateInterval);
    expect(intervalFor("mid")).toBe(DEFAULT_SIMULATION_UPDATE.midUpdateInterval);
    expect(intervalFor("far")).toBe(DEFAULT_SIMULATION_UPDATE.farUpdateInterval);
    expect(DEFAULT_SIMULATION_UPDATE.nearUpdateInterval).toBeLessThan(DEFAULT_SIMULATION_UPDATE.midUpdateInterval);
    expect(DEFAULT_SIMULATION_UPDATE.midUpdateInterval).toBeLessThan(DEFAULT_SIMULATION_UPDATE.farUpdateInterval);
    expect(DEFAULT_SIMULATION_UPDATE.farUpdateInterval).toBeLessThan(5);
  });

  it("keeps every interval positive and different from a stopped simulation", () => {
    const values = Object.values(DEFAULT_SIMULATION_UPDATE);
    expect(values).toHaveLength(5);
    for (const value of values) {
      expect(value).toBeGreaterThan(0);
      expect(value).toBeLessThanOrEqual(1);
    }
  });
});
