import { describe, expect, it } from "vitest";
import { WeatherTimeline } from "../../../src/simulation/weather/weather-timeline";
import {
  SEASON_WEATHER_WEIGHTS,
  WEATHER_LABELS,
  WEATHER_PROFILES,
  WEATHER_TRANSITIONS,
  WEATHER_TYPES,
  type WeatherType,
} from "../../../src/simulation/weather/weather-types";
import {
  OUTDOOR_APPEAL_THRESHOLD,
  waitsOutWeather,
  weatherEffects,
} from "../../../src/simulation/weather/weather-effects";
import type { WeatherState } from "../../../src/simulation/weather/weather-types";
import type { LocationIndex } from "../../../src/simulation/locations";

const SEED = "little-town-001";
const DAY = 1440;

function minuteOfType(timeline: WeatherTimeline, type: WeatherType, from: number, to: number, step = 30): number {
  let total = 0;
  for (let minute = from; minute < to; minute += step) {
    if (timeline.stateAt(minute).type === type) total += step;
  }
  return total;
}

const locations = {
  parks: ["green-1"],
  marketRoads: ["edge-market"],
  riversideRoads: ["edge-river"],
} as Pick<LocationIndex, "parks" | "marketRoads" | "riversideRoads">;

describe("天气时间线", () => {
  it("同一 seed 逐段一致，段与段首尾相接", () => {
    const left = new WeatherTimeline({ seed: SEED });
    const right = new WeatherTimeline({ seed: SEED });
    for (let minute = 0; minute < 5 * DAY; minute += 37) {
      expect(left.stateAt(minute), `第 ${minute} 分钟`).toEqual(right.stateAt(minute));
    }
    const segments = left.segments();
    expect(segments.length, "五天里应生成多段天气").toBeGreaterThan(5);
    for (let index = 1; index < segments.length; index += 1) {
      expect(segments[index].start, "上一段结束即下一段开始").toBe(segments[index - 1].end);
    }
    expect(segments[0].start).toBe(0);
  });

  it("每段时长落在该天气的区间内，状态覆盖整段时间", () => {
    const timeline = new WeatherTimeline({ seed: SEED });
    for (let minute = 0; minute < 30 * DAY; minute += 600) timeline.stateAt(minute);
    for (const segment of timeline.segments()) {
      const profile = WEATHER_PROFILES[segment.state.type];
      const duration = segment.end - segment.start;
      expect(duration, `${segment.state.type} 时长`).toBeGreaterThanOrEqual(profile.minMinutes);
      expect(duration, `${segment.state.type} 时长`).toBeLessThanOrEqual(profile.maxMinutes);
      expect(timeline.stateAt(segment.start).type).toBe(segment.state.type);
      expect(timeline.stateAt(segment.end - 1).type).toBe(segment.state.type);
      expect(timeline.stateAt(segment.end).type).not.toBe(segment.state.type);
      expect(segment.state.intensity).toBeGreaterThanOrEqual(0);
      expect(segment.state.intensity).toBeLessThanOrEqual(1);
      expect(Number.isFinite(segment.state.temperature)).toBe(true);
    }
  });

  it("夏天雨多、冬天雾多", () => {
    const timeline = new WeatherTimeline({ seed: SEED });
    const years = 4;
    let summerRain = 0;
    let winterRain = 0;
    let summerFog = 0;
    let winterFog = 0;
    for (let year = 0; year < years; year += 1) {
      const summerStart = year * 360 * DAY + 90 * DAY; // 四月起，夏季三个月
      const winterStart = year * 360 * DAY + 270 * DAY; // 十月起，冬季三个月
      for (const type of ["light-rain", "moderate-rain", "heavy-rain"] as WeatherType[]) {
        summerRain += minuteOfType(timeline, type, summerStart, summerStart + 90 * DAY);
        winterRain += minuteOfType(timeline, type, winterStart, winterStart + 90 * DAY);
      }
      summerFog += minuteOfType(timeline, "fog", summerStart, summerStart + 90 * DAY);
      winterFog += minuteOfType(timeline, "fog", winterStart, winterStart + 90 * DAY);
    }
    expect(summerRain, "夏季降雨分钟应明显多于冬季").toBeGreaterThan(winterRain);
    expect(winterFog, "冬季起雾应多于夏季").toBeGreaterThan(summerFog);
  });

  it("懒推进与从头重算得到同一状态", () => {
    const stepped = new WeatherTimeline({ seed: SEED });
    for (let minute = 0; minute <= 4000; minute += 25) stepped.stateAt(minute);
    const fresh = new WeatherTimeline({ seed: SEED });
    for (const minute of [1, 512, 1439, 1440, 2777, 4000]) {
      expect(stepped.stateAt(minute)).toEqual(fresh.stateAt(minute));
      expect(stepped.stateAt(minute)).toEqual(fresh.stateAt(minute));
    }
  });

  it("调试覆盖把天气钉在一种状态上", () => {
    const timeline = new WeatherTimeline({ seed: SEED, forced: "heavy-rain" });
    const state = timeline.stateAt(10 * DAY);
    expect(state.type).toBe("heavy-rain");
    expect(state.expectedEndAt).toBeUndefined();
    const snapshot = timeline.snapshotAt(10 * DAY);
    expect(snapshot.label).toBe("大雨");
    expect(snapshot.remainingMinutes).toBeUndefined();
    expect(timeline.stateAt(10 * DAY + 600).type).toBe("heavy-rain");
  });

  it("换天气不重写已经发生过的天空", () => {
    const timeline = new WeatherTimeline({ seed: SEED, forced: "snow" });
    expect(timeline.stateAt(600).type).toBe("snow");
    timeline.force("clear");
    expect(timeline.stateAt(600).type).toBe("clear");
    expect(timeline.stateAt(599).type).toBe("snow");
    expect(timeline.stateAt(750).type).toBe("clear");
    // The climate cache is rebuilt from the kept intervals: snow still exists
    // in the history that preceded the switch.
    expect(timeline.climateFor(600).snowCoverage).toBeGreaterThan(0);
  });

  it("八态齐全，雪只在冬季有重量", () => {
    expect(WEATHER_TYPES).toHaveLength(8);
    expect(new Set(WEATHER_TYPES).size).toBe(8);
    expect(WEATHER_LABELS.snow).toBe("雪");
    expect(SEASON_WEATHER_WEIGHTS.winter.snow, "冬季雪权重").toBeGreaterThan(0);
    for (const season of ["spring", "summer", "autumn"] as const) {
      expect(SEASON_WEATHER_WEIGHTS[season].snow, `${season} 雪权重`).toBe(0);
    }
  });

  it("冬季能从别的天进雪，也能从雪走出去再回来", () => {
    const entering = WEATHER_TYPES.filter((from) => (WEATHER_TRANSITIONS[from].snow ?? 0) > 0);
    expect(entering, "至少要有一条进雪的转移").not.toHaveLength(0);
    const leaving = Object.keys(WEATHER_TRANSITIONS.snow) as WeatherType[];
    expect(leaving, "雪必须有后继状态").not.toHaveLength(0);
    const canReturn = leaving.some((next) => (WEATHER_TRANSITIONS[next].snow ?? 0) > 0);
    expect(canReturn, "出雪之后还能再进雪").toBe(true);
    // 所有进雪的后继也必须在冬季有非零季节权重，否则这条转移永远无效。
    for (const from of entering) {
      expect(WEATHER_TRANSITIONS[from].snow, from).toBeGreaterThan(0);
      expect(SEASON_WEATHER_WEIGHTS.winter[from], from).toBeGreaterThan(0);
    }
  });

  it("雪比中雨更保守：四组效果都往更不宜出门的方向走", () => {
    const snow = weatherEffects({ type: "snow" } as WeatherState);
    const rain = weatherEffects({ type: "moderate-rain" } as WeatherState);
    expect(snow.outdoorAppeal, "户外吸引力").toBeLessThan(rain.outdoorAppeal);
    expect(snow.walkSpeedFactor, "步速").toBeLessThan(rain.walkSpeedFactor);
    expect(snow.visibility, "能见度").toBeLessThan(rain.visibility);
    expect(snow.shelterAppeal, "遮蔽需求").toBeGreaterThan(rain.shelterAppeal);
    expect(snow.walkDistanceWeight, "就近买权重").toBeGreaterThan(rain.walkDistanceWeight);
  });

  it("强制雪天给出雪标签且不带结束时刻", () => {
    const timeline = new WeatherTimeline({ seed: SEED, forced: "snow" });
    const snapshot = timeline.snapshotAt(2 * DAY);
    expect(snapshot.type).toBe("snow");
    expect(snapshot.label).toBe("雪");
    expect(snapshot.expectedEndAt).toBeUndefined();
    expect(snapshot.remainingMinutes).toBeUndefined();
  });

  it("影响参数：晴天全开、大雨劝退户外、步速随雨下降", () => {
    expect(weatherEffects(null)).toEqual(weatherEffects({ type: "clear" } as WeatherState));
    expect(weatherEffects({ type: "clear" } as WeatherState).outdoorAppeal).toBe(1);
    expect(weatherEffects({ type: "heavy-rain" } as WeatherState).outdoorAppeal).toBeLessThan(
      OUTDOOR_APPEAL_THRESHOLD,
    );
    const clear = weatherEffects({ type: "clear" } as WeatherState).walkSpeedFactor;
    const light = weatherEffects({ type: "light-rain" } as WeatherState).walkSpeedFactor;
    const heavy = weatherEffects({ type: "heavy-rain" } as WeatherState).walkSpeedFactor;
    expect(clear).toBeGreaterThan(light);
    expect(light).toBeGreaterThan(heavy);
    expect(weatherEffects({ type: "heavy-rain" } as WeatherState).walkDistanceWeight).toBeGreaterThan(1);
    expect(weatherEffects({ type: "fog" } as WeatherState).visibility).toBeLessThan(0.5);
  });

  it("只有户外闲暇会被雨推迟，工作与采买照常", () => {
    const heavy = { type: "heavy-rain" } as WeatherState;
    const drizzle = { type: "light-rain" } as WeatherState;
    expect(waitsOutWeather(heavy, "resting", "green-1", locations)).toBe(true);
    expect(waitsOutWeather(heavy, "socializing", "edge-river", locations)).toBe(true);
    expect(waitsOutWeather(heavy, "shopping", "edge-market", locations)).toBe(false);
    expect(waitsOutWeather(heavy, "working", "edge-market", locations)).toBe(false);
    expect(waitsOutWeather(heavy, "resting", "bldg-0001", locations)).toBe(false);
    expect(waitsOutWeather(drizzle, "resting", "green-1", locations)).toBe(false);
    expect(waitsOutWeather(null, "resting", "green-1", locations)).toBe(false);
  });
});
