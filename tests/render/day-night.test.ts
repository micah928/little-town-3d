import { describe, expect, it } from "vitest";
import { DUSK_SUN, NIGHT_SKY, dayPhase, daylightFactor, warmthFactor } from "../../src/render/environment/day-night";

const at = (hour: number, minute = 0) => hour * 60 + minute;

describe("day-night curve", () => {
  it("cuts the day into night, dawn, day and dusk", () => {
    expect(dayPhase(at(3))).toBe("night");
    expect(dayPhase(at(6))).toBe("dawn");
    expect(dayPhase(at(12))).toBe("day");
    expect(dayPhase(at(19))).toBe("dusk");
    expect(dayPhase(at(22))).toBe("night");
  });

  it("is 1 at noon, 0 in the dead of night, and rises monotonically after dawn", () => {
    expect(daylightFactor(at(12))).toBeCloseTo(1, 6);
    expect(daylightFactor(at(3))).toBe(0);
    expect(daylightFactor(at(23, 30))).toBe(0);
    let previous = -1;
    for (let minute = at(5, 30); minute <= at(7); minute += 5) {
      const value = daylightFactor(minute);
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
  });

  it("warms the light at both golden hours and nowhere else", () => {
    expect(warmthFactor(at(12))).toBe(0);
    expect(warmthFactor(at(19))).toBeGreaterThan(0.5);
    expect(warmthFactor(at(6, 15))).toBeGreaterThan(0.5);
    expect(warmthFactor(at(2))).toBe(0);
  });

  it("wraps minutes past midnight instead of returning garbage", () => {
    expect(daylightFactor(at(24, 0))).toBe(daylightFactor(0));
    expect(daylightFactor(-60)).toBe(daylightFactor(23 * 60));
    expect(daylightFactor(Number.NaN)).toBe(daylightFactor(at(12)));
  });

  it("exports the night palette the scene leans on", () => {
    expect(NIGHT_SKY).toMatch(/^#[0-9a-f]{6}$/i);
    expect(DUSK_SUN).toMatch(/^#[0-9a-f]{6}$/i);
  });
});
