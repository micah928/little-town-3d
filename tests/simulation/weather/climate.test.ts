import { describe, expect, it } from "vitest";
import {
  SNOW_RETENTION_MINUTES,
  advanceClimate,
  airTemperatureAt,
  dayOfYearOf,
  initialClimate,
  seasonalTemperatureAt,
  type ClimateInput,
  type ClimateState,
} from "../../../src/simulation/weather/climate";
import { WeatherTimeline } from "../../../src/simulation/weather/weather-timeline";

const DAY = 1440;
const CLEAR: ClimateInput = { type: "clear", intensity: 0, offset: 0 };
const COLD: ClimateInput = { type: "clear", intensity: 0, offset: -8 };
const WARM: ClimateInput = { type: "clear", intensity: 0, offset: 6 };
const RAIN: ClimateInput = { type: "moderate-rain", intensity: 0.7, offset: -1 };

function runSnow(state: ClimateState, start: number, minutes: number, input: ClimateInput): ClimateState {
  let next = state;
  for (let elapsed = 0; elapsed < minutes; elapsed += 10) next = advanceClimate(next, start + elapsed, input, 10);
  return next;
}

describe("连续气候", () => {
  it("年曲线连续，不在节气日跳变", () => {
    expect(seasonalTemperatureAt(201)).toBeGreaterThan(26);
    expect(seasonalTemperatureAt(20)).toBeLessThan(5);
    for (let day = 1; day < 365; day += 1) {
      expect(Math.abs(seasonalTemperatureAt(day + 1) - seasonalTemperatureAt(day))).toBeLessThan(0.3);
    }
    expect(dayOfYearOf({ year: 1101, month: 2, day: 4 })).toBe(35);
    expect(dayOfYearOf({ year: 1104, month: 3, day: 1 })).toBe(61);
  });

  it("昼夜温差落在下午与凌晨", () => {
    const dayStart = 10 * DAY;
    const afternoon = airTemperatureAt(dayStart + 14 * 60, CLEAR);
    const night = airTemperatureAt(dayStart + 2 * 60, CLEAR);
    expect(afternoon - night).toBeGreaterThan(8);
    expect(afternoon).toBeGreaterThan(night);
  });

  it("低温下初雪保留 72 小时，回暖/暖雨会提前融化", () => {
    const start = 10 * DAY;
    let state = initialClimate(start, COLD);
    state = { ...state, snowCoverage: 0.8, snowAgeMinutes: 0 };
    const retained = runSnow(state, start, SNOW_RETENTION_MINUTES, COLD);
    expect(retained.snowAgeMinutes).toBe(SNOW_RETENTION_MINUTES);
    expect(retained.snowCoverage).toBeGreaterThan(0.4);
    const coldNextDay = runSnow(retained, start + SNOW_RETENTION_MINUTES, 24 * 60, COLD);
    const warmNextDay = runSnow(retained, start + SNOW_RETENTION_MINUTES, 24 * 60, WARM);
    expect(warmNextDay.snowCoverage).toBeLessThan(coldNextDay.snowCoverage);
    expect(warmNextDay.snowCoverage).toBeLessThan(retained.snowCoverage);
  });

  it("水面结冰与回暖融冰分别累积", () => {
    const start = 10 * DAY;
    let cold = initialClimate(start, CLEAR);
    cold = { ...cold, waterTemperature: -2, iceCoverage: 0 };
    const frozen = runSnow(cold, start, 6 * 60, CLEAR);
    expect(frozen.iceCoverage).toBeGreaterThan(0);
    let warm = { ...frozen, waterTemperature: 6 };
    warm = runSnow(warm, start + 6 * 60, 6 * 60, CLEAR);
    expect(warm.iceCoverage).toBeLessThan(frozen.iceCoverage);
  });

  it("雨停后地面逐步干燥，水体热惯性大于空气", () => {
    const start = 10 * DAY;
    let wet = initialClimate(start, CLEAR);
    wet = runSnow(wet, start, 60, RAIN);
    expect(wet.surfaceWetness).toBeGreaterThan(0.15);
    const drying = runSnow(wet, start + 60, 4 * 60, CLEAR);
    expect(drying.surfaceWetness).toBeLessThan(wet.surfaceWetness);
    expect(Math.abs(drying.waterTemperature - wet.waterTemperature)).toBeLessThan(1.2);
  });

  it("天气快照带上最低、最高、水温与积雪", () => {
    const timeline = new WeatherTimeline({ seed: "climate-test", forced: "clear" });
    const snapshot = timeline.snapshotAt(10 * DAY);
    expect(snapshot.temperatureMin).toBeDefined();
    expect(snapshot.temperatureMax).toBeGreaterThan(snapshot.temperatureMin!);
    expect(snapshot.waterTemperature).toBeDefined();
    expect(snapshot.snowCoverage).toBe(0);
    const snow = new WeatherTimeline({ seed: "climate-test", forced: "snow" });
    expect(snow.snapshotAt(10 * DAY).snowCoverage).toBeGreaterThan(0.5);
  });
});