import { describe, expect, it } from "vitest";
import { BIANJING_LATITUDE_DEG, SYNODIC_MONTH_DAYS, solarState } from "../../../src/render/environment/sky/solar";

const at = (hour: number, minute = 0): number => hour * 60 + minute;
/** Day 105 is 15 April and day 355 is 21 December: an early spring and a winter noon. */
const SPRING_DAY = 105;
const SUMMER_DAY = 172;
const WINTER_DAY = 355;

describe("solar state", () => {
  it("puts the noon sun higher in summer than in winter", () => {
    const summer = solarState(at(12), SUMMER_DAY);
    const winter = solarState(at(12), WINTER_DAY);
    expect(summer.sunElevationDeg).toBeGreaterThan(winter.sunElevationDeg);
    expect(summer.sunElevationDeg).toBeGreaterThan(60);
    expect(winter.sunElevationDeg).toBeGreaterThan(0);
    // 90 - 34.8 ± 23.44, the textbook northern-hemisphere noon height.
    expect(summer.sunElevationDeg).toBeCloseTo(90 - BIANJING_LATITUDE_DEG + 23.44, 0);
    expect(winter.sunElevationDeg).toBeCloseTo(90 - BIANJING_LATITUDE_DEG - 23.44, 0);
  });

  it("calls 23:00 night and 12:00 day", () => {
    expect(solarState(at(23), SPRING_DAY).nightFactor).toBe(1);
    expect(solarState(at(12), SPRING_DAY).nightFactor).toBe(0);
    expect(solarState(at(12), WINTER_DAY).nightFactor).toBe(0);
    expect(solarState(at(3), SPRING_DAY).nightFactor).toBe(1);
    // Dawn and dusk are neither: the factor follows the sun, not a fixed clock window.
    const dawn = solarState(at(5, 30), SPRING_DAY).nightFactor;
    const dusk = solarState(at(18, 30), SPRING_DAY).nightFactor;
    expect(dawn).toBeGreaterThan(0);
    expect(dawn).toBeLessThan(1);
    expect(dusk).toBeCloseTo(dawn, 2);
  });

  it("moves the sun through east, south and west", () => {
    const morning = solarState(at(6), SPRING_DAY);
    const noon = solarState(at(12), SPRING_DAY);
    const evening = solarState(at(18), SPRING_DAY);
    expect(morning.sunAzimuthDeg).toBeGreaterThan(0);
    expect(morning.sunAzimuthDeg).toBeLessThan(90);
    expect(noon.sunAzimuthDeg).toBeCloseTo(180, 1);
    expect(evening.sunAzimuthDeg).toBeGreaterThan(270);
    expect(evening.sunAzimuthDeg).toBeLessThan(360);
    // Monotonic east to west across the daylight hours.
    let previous = -1;
    for (let minute = at(7); minute <= at(17); minute += 30) {
      const azimuth = solarState(minute, SPRING_DAY).sunAzimuthDeg;
      expect(azimuth).toBeGreaterThan(previous);
      previous = azimuth;
    }
  });

  it("wraps the moon phase on a synodic month inside [0, 1)", () => {
    let previous = -1;
    let wraps = 0;
    for (let day = 1; day <= 365; day += 1) {
      const phase = solarState(at(12), day).moonPhase;
      expect(phase).toBeGreaterThanOrEqual(0);
      expect(phase).toBeLessThan(1);
      if (phase < previous) wraps += 1;
      previous = phase;
    }
    expect(wraps).toBe(Math.floor(364 / SYNODIC_MONTH_DAYS));
    // Day 16 is a full moon and day 1 a new one, so the phase is anchored to the calendar.
    expect(solarState(at(12), 1).moonPhase).toBe(0);
    expect(solarState(at(12), 16).moonPhase).toBeCloseTo(0.508, 3);
  });

  it("takes the almanac phase override and derives illumination from it", () => {
    const newMoon = solarState(at(22), SPRING_DAY, 0);
    const fullMoon = solarState(at(22), SPRING_DAY, 0.5);
    expect(newMoon.moonPhase).toBe(0);
    expect(newMoon.moonIllumination).toBe(0);
    expect(fullMoon.moonPhase).toBe(0.5);
    expect(fullMoon.moonIllumination).toBeCloseTo(1, 6);
    expect(solarState(at(22), SPRING_DAY, 1.5).moonPhase).toBeCloseTo(0.5, 6);
    expect(solarState(at(22), SPRING_DAY, Number.NaN).moonPhase).toBe(solarState(at(22), SPRING_DAY).moonPhase);
  });

  it("returns the same state for the same minute twice", () => {
    const first = solarState(at(17, 45), 210);
    const second = solarState(at(17, 45), 210);
    expect(second).toEqual(first);
    expect(Number.isFinite(first.moonElevationDeg)).toBe(true);
  });

  it("keeps the sun under the horizon at midnight and above it at noon", () => {
    expect(solarState(at(0), SPRING_DAY).sunElevationDeg).toBeLessThan(0);
    expect(solarState(at(12), SPRING_DAY).sunElevationDeg).toBeGreaterThan(0);
    expect(solarState(at(23), SPRING_DAY).sunElevationDeg).toBeLessThan(-10);
    // 05:30 in mid April is the moment the disc touches the horizon.
    expect(Math.abs(solarState(at(5, 30), SPRING_DAY).sunElevationDeg)).toBeLessThan(1.5);
  });

  it("dims and warms the sun colour with the day-night curve", () => {
    const noon = solarState(at(12), SPRING_DAY);
    const evening = solarState(at(18, 30), SPRING_DAY);
    const dusk = solarState(at(19), SPRING_DAY);
    const night = solarState(at(23), SPRING_DAY);
    expect(noon.sunIntensity).toBeCloseTo(1, 3);
    expect(evening.sunIntensity).toBeGreaterThan(0);
    expect(evening.sunIntensity).toBeLessThan(noon.sunIntensity);
    expect(dusk.sunIntensity).toBe(0);
    expect(night.sunIntensity).toBe(0);
    expect(noon.sunColor).toMatch(/^#[0-9a-f]{6}$/);
    expect(dusk.sunColor).not.toBe(noon.sunColor);
  });

  it("wraps out-of-range and non-finite input instead of returning garbage", () => {
    expect(solarState(at(25), SPRING_DAY)).toEqual(solarState(at(1), SPRING_DAY));
    expect(solarState(-60, SPRING_DAY)).toEqual(solarState(at(23), SPRING_DAY));
    expect(solarState(Number.NaN, SPRING_DAY)).toEqual(solarState(at(12), SPRING_DAY));
    const wrapped = solarState(at(12), 366);
    expect(wrapped.sunElevationDeg).toBeCloseTo(solarState(at(12), 1).sunElevationDeg, 6);
  });
});