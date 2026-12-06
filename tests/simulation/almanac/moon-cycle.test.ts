import { describe, expect, it } from "vitest";
import { almanacAt } from "../../../src/simulation/almanac/bianjing-almanac";
import { dayOfYear } from "../../../src/render/environment/sky/sky-direction";
import { solarState } from "../../../src/render/environment/sky/solar";

/** Day 0 is 1101-02-04; 1101 lunar 正月初一 is day 3. */
const LUNAR_NEW_YEAR_DAY = 3;
const NIGHT_MINUTE = 21 * 60;

function moonOn(lunarDay: number) {
  return almanacAt((LUNAR_NEW_YEAR_DAY + lunarDay - 1) * 1440 + NIGHT_MINUTE).moon;
}

function skyAt(dayOffset: number, minute: number) {
  const almanac = almanacAt(dayOffset * 1440 + minute);
  return solarState(minute, dayOfYear(almanac.date), almanac.moon.phase);
}

describe("moon through one lunar month", () => {
  it("grows from new moon to full and then wanes", () => {
    const days = [1, 5, 8, 15, 22, 29].map((day) => moonOn(day));
    expect(days[0]!.phase).toBeLessThan(0.02);
    expect(days[0]!.illumination).toBeLessThan(0.01);
    expect(days[1]!.phase).toBeGreaterThan(days[0]!.phase);
    expect(days[2]!.phase).toBeGreaterThan(days[1]!.phase);
    expect(days[3]!.phase).toBeGreaterThan(days[2]!.phase);
    expect(days[3]!.illumination).toBeGreaterThan(0.97);
    expect(days[4]!.waxing).toBe(false);
    expect(days[4]!.phase).toBeGreaterThan(days[3]!.phase);
    expect(days[5]!.phase).toBeGreaterThan(0.9);
    expect(days[5]!.illumination).toBeLessThan(0.05);
    expect(days[5]!.waxing).toBe(false);
  });

  it("peaks across the fifteenth and sixteenth nights", () => {
    const fifteenth = moonOn(15).illumination;
    const sixteenth = moonOn(16).illumination;
    expect(fifteenth).toBeGreaterThan(0.97);
    expect(sixteenth).toBeGreaterThan(0.97);
    expect(Math.abs(fifteenth - sixteenth)).toBeLessThan(0.02);
  });

  it("rises and sets through the night", () => {
    // Waxing crescent sets in the west after dusk.
    const crescentDay = LUNAR_NEW_YEAR_DAY + 5 - 1;
    const early = skyAt(crescentDay, 17 * 60);
    const late = skyAt(crescentDay, 20 * 60);
    expect(early.moonElevationDeg).toBeGreaterThan(25);
    expect(late.moonElevationDeg).toBeLessThan(early.moonElevationDeg);

    // Full moon is still climbing at 19:00 and has set by dawn.
    const fullDay = LUNAR_NEW_YEAR_DAY + 15 - 1;
    const dusk = skyAt(fullDay, 19 * 60);
    const midnight = skyAt(fullDay, 22 * 60);
    const dawn = skyAt(fullDay, 4 * 60);
    expect(dusk.moonElevationDeg).toBeGreaterThan(0);
    expect(midnight.moonElevationDeg).toBeGreaterThan(dusk.moonElevationDeg);
    expect(dawn.moonElevationDeg).toBeLessThan(10);
  });
});
