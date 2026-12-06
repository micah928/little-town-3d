import { describe, expect, it } from "vitest";
import {
  SURFACE_CLASSES,
  advanceSurfaceSnow,
  aggregateSurfaceSnow,
  initialSurfaceSnow,
  surfacesFromAggregate,
  type SurfaceSnowMap,
} from "../../../src/simulation/weather/surface-snow";
import type { ClimateInput } from "../../../src/simulation/weather/climate";

const DAY = 1440;
const COLD: ClimateInput = { type: "clear", intensity: 0, offset: -8 };
const SNOW: ClimateInput = { type: "snow", intensity: 0.7, offset: -3 };
const WARM_RAIN: ClimateInput = { type: "heavy-rain", intensity: 0.95, offset: 6 };

function step(map: SurfaceSnowMap, minute: number, minutes: number, input: ClimateInput): SurfaceSnowMap {
  let next = map;
  for (let elapsed = 0; elapsed < minutes; elapsed += 10) {
    next = advanceSurfaceSnow(
      next,
      minute + elapsed + 10,
      input.offset + 4,
      input.offset + 3,
      input,
      10,
    );
  }
  return next;
}

describe("逐表面积雪", () => {
  it("一场雪后六类表面各有可辨认的覆盖与厚度", () => {
    const start = 300 * DAY + 6 * 60;
    let surfaces = initialSurfaceSnow(-2, -1);
    surfaces = step(surfaces, start, 16 * 60, SNOW);
    const values = SURFACE_CLASSES.map((key) => surfaces[key].coverage);
    expect(Math.max(...values)).toBeGreaterThan(0.7);
    expect(Math.min(...values)).toBeLessThan(0.55);
    expect(new Set(values.map((value) => value.toFixed(2))).size).toBeGreaterThanOrEqual(5);
    expect(surfaces["roof-shade"].coverage).toBeGreaterThan(surfaces["roof-sun"].coverage);
    expect(surfaces["roof-shade"].depthCm).toBeGreaterThan(surfaces.bridge.depthCm);
    expect(aggregateSurfaceSnow(surfaces).snowCoverage).toBeGreaterThan(0.5);
  });

  it("停雪后先压实，低温和暖雨分别决定保留与融化", () => {
    const start = 300 * DAY + 6 * 60;
    const fresh = step(initialSurfaceSnow(-2, -1), start, 16 * 60, SNOW);
    const settled = step(fresh, start + 16 * 60, 6 * 60, COLD);
    expect(settled.courtyard.compaction).toBeGreaterThan(fresh.courtyard.compaction);
    expect(settled.courtyard.depthCm).toBeLessThan(fresh.courtyard.depthCm);
    expect(settled["roof-shade"].coverage).toBeGreaterThan(0.25);
    const warm = step(fresh, start + 16 * 60, 24 * 60, WARM_RAIN);
    expect(warm["roof-shade"].coverage).toBeLessThan(settled["roof-shade"].coverage);
    expect(aggregateSurfaceSnow(warm).snowCoverage).toBeLessThan(
      aggregateSurfaceSnow(settled).snowCoverage,
    );
  });

  it("低温 72 小时仍有残雪，之后没有 72h 悬崖式归零", () => {
    const start = 300 * DAY + 6 * 60;
    const fresh = step(initialSurfaceSnow(-2, -1), start, 16 * 60, SNOW);
    const t72 = step(fresh, start + 16 * 60, 72 * 60, COLD);
    const t96 = step(t72, start + 16 * 60 + 72 * 60, 24 * 60, COLD);
    expect(t72["roof-shade"].coverage).toBeGreaterThan(0.3);
    expect(t96["roof-shade"].coverage).toBeGreaterThanOrEqual(0);
    expect(t96["roof-shade"].coverage).toBeLessThan(t72["roof-shade"].coverage + 0.02);
    expect(t72["roof-shade"].ageMinutes).toBeGreaterThanOrEqual(72 * 60);
  });

  it("旧版单一 snowCoverage 状态可以无损提升为六表面", () => {
    const legacy = surfacesFromAggregate(0.8, 6, 1200, 0.2, -2, 900);
    for (const key of SURFACE_CLASSES) {
      expect(legacy[key].coverage).toBe(0.8);
      expect(legacy[key].depthCm).toBe(6);
      expect(legacy[key].ageMinutes).toBe(1200);
    }
    expect(JSON.parse(JSON.stringify(legacy))).toEqual(legacy);
  });
});
