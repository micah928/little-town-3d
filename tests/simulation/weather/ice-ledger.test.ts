import { describe, expect, it } from "vitest";
import {
  ICE_CENTER_AREA_FRACTION,
  ICE_SHORE_AREA_FRACTION,
  advanceClimate,
  combineIceCoverage,
  initialClimate,
  type ClimateInput,
  type ClimateState,
} from "../../../src/simulation/weather/climate";

const DAY = 1440;
const START = 10 * DAY;
const COLD: ClimateInput = { type: "clear", intensity: 0, offset: -8 };
const WARM: ClimateInput = { type: "clear", intensity: 0, offset: 6 };

function run(state: ClimateState, start: number, minutes: number, input: ClimateInput): ClimateState {
  let next = state;
  for (let elapsed = 0; elapsed < minutes; elapsed += 10) next = advanceClimate(next, start + elapsed, input, 10);
  return next;
}

function coldWater(): ClimateState {
  const state = initialClimate(START, COLD);
  return {
    ...state,
    waterTemperature: -2,
    iceCoverage: 0,
    iceShoreCoverage: 0,
    iceCenterCoverage: 0,
  };
}

describe("双冰账本", () => {
  it("岸冰先形成，河心在岸冰稳定后才开始封冻", () => {
    const early = run(coldWater(), START, 3 * 60, COLD);
    expect(early.iceShoreCoverage).toBeGreaterThan(0.3);
    expect(early.iceCenterCoverage).toBe(0);
    expect(early.iceShoreCoverage).toBeGreaterThan(early.iceCenterCoverage);

    const later = run(early, START + 3 * 60, 6 * 60, COLD);
    expect(later.iceCenterCoverage).toBeGreaterThan(0.2);
    expect(later.iceCenterCoverage).toBeGreaterThan(early.iceCenterCoverage);
    expect(later.iceShoreCoverage).toBeGreaterThan(0.7);
  });

  it("总冰覆盖是岸冰与河心的面积加权和", () => {
    const frozen = run(coldWater(), START, 16 * 60, COLD);
    expect(frozen.iceCoverage).toBeCloseTo(
      frozen.iceShoreCoverage * ICE_SHORE_AREA_FRACTION + frozen.iceCenterCoverage * ICE_CENTER_AREA_FRACTION,
      3,
    );
    expect(combineIceCoverage(1, 0)).toBeCloseTo(ICE_SHORE_AREA_FRACTION, 5);
    expect(combineIceCoverage(0, 1)).toBeCloseTo(ICE_CENTER_AREA_FRACTION, 5);
    expect(combineIceCoverage(-1, 2)).toBeCloseTo(ICE_CENTER_AREA_FRACTION, 5);
  });

  it("回暖时河心先融，岸冰保留更久", () => {
    const frozen = run(coldWater(), START, 16 * 60, COLD);
    const thaw = run({ ...frozen, waterTemperature: 6 }, START + 16 * 60, 2 * 60, WARM);
    expect(thaw.iceCenterCoverage).toBeLessThan(frozen.iceCenterCoverage);
    expect(thaw.iceShoreCoverage).toBeLessThan(frozen.iceShoreCoverage);
    expect(thaw.iceShoreCoverage).toBeGreaterThan(thaw.iceCenterCoverage);

    const later = run({ ...frozen, waterTemperature: 6 }, START + 16 * 60, 6 * 60, WARM);
    expect(later.iceCenterCoverage).toBe(0);
    expect(later.iceShoreCoverage).toBeGreaterThan(0.5);
  });

  it("结冰状态可 JSON 往返，旧单一冰覆盖也能升级", () => {
    const frozen = run(coldWater(), START, 9 * 60, COLD);
    const restored = JSON.parse(JSON.stringify(frozen)) as ClimateState;
    expect(restored.iceShoreCoverage).toBe(frozen.iceShoreCoverage);
    expect(restored.iceCenterCoverage).toBe(frozen.iceCenterCoverage);
    expect(restored.iceCoverage).toBe(frozen.iceCoverage);
    expect(Number.isFinite(restored.iceShoreCoverage)).toBe(true);
    expect(Number.isFinite(restored.iceCenterCoverage)).toBe(true);

    const legacy = { ...initialClimate(START, COLD), iceCoverage: 0.6 } as ClimateState;
    delete (legacy as Partial<ClimateState>).iceShoreCoverage;
    delete (legacy as Partial<ClimateState>).iceCenterCoverage;
    const upgraded = advanceClimate(legacy, START, COLD, 10);
    expect(upgraded.iceShoreCoverage).toBeGreaterThanOrEqual(0.6);
    expect(upgraded.iceCenterCoverage).toBeGreaterThanOrEqual(0.6);
  });
});
