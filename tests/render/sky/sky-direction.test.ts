import { describe, expect, it } from "vitest";
import { dayOfYear, solarVector } from "../../../src/render/environment/sky/sky-direction";

describe("sky direction", () => {
  it("counts the day of the year from the almanac date", () => {
    expect(dayOfYear({ year: 1101, month: 1, day: 1 })).toBe(1);
    expect(dayOfYear({ year: 1101, month: 2, day: 4 })).toBe(35);
    expect(dayOfYear({ year: 1101, month: 12, day: 31 })).toBe(365);
  });

  it("grows by one day in a leap February", () => {
    expect(dayOfYear({ year: 1104, month: 3, day: 1 })).toBe(61);
    expect(dayOfYear({ year: 1101, month: 3, day: 1 })).toBe(60);
    // 1100 is divisible by 100 but not by 400, so it is not a leap year.
    expect(dayOfYear({ year: 1100, month: 3, day: 1 })).toBe(60);
  });

  it("puts north at -Z and east at +X", () => {
    const north = solarVector(0, 0);
    expect(north.x).toBeCloseTo(0, 6);
    expect(north.z).toBeCloseTo(-1, 6);
    const east = solarVector(90, 0);
    expect(east.x).toBeCloseTo(1, 6);
    expect(east.z).toBeCloseTo(0, 6);
    const south = solarVector(180, 0);
    expect(south.z).toBeCloseTo(1, 6);
  });

  it("rises straight up at noon and keeps the radius", () => {
    const noon = solarVector(180, 90, 220);
    expect(noon.y).toBeCloseTo(220, 6);
    expect(Math.hypot(noon.x, noon.z)).toBeCloseTo(0, 6);
    const low = solarVector(90, 10, 220);
    expect(Math.hypot(low.x, low.y, low.z)).toBeCloseTo(220, 6);
  });
});
