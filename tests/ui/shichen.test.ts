import { describe, expect, it } from "vitest";
import {
  SHICHEN,
  absoluteShichenLabel,
  normalizeMinuteOfDay,
  quarterIndexOf,
  quarterLabelOf,
  shichenForMinute,
  shichenIndexOf,
  shichenSegments,
} from "../../src/ui/time/shichen";

/** 0 … 23 → the watch that owns the whole hour. */
const BY_HOUR = [
  "zi", "chou", "chou", "yin", "yin", "mao", "mao", "chen", "chen", "si", "si", "wu",
  "wu", "wei", "wei", "shen", "shen", "you", "you", "xu", "xu", "hai", "hai", "zi",
] as const;

describe("十二时辰 mapping", () => {
  it("puts both 23:30 and 00:30 inside 子时", () => {
    expect(shichenForMinute(23 * 60 + 30).definition.id).toBe("zi");
    expect(shichenForMinute(30).definition.id).toBe("zi");
    expect(shichenForMinute(0).definition.id).toBe("zi");
    expect(shichenForMinute(59).definition.id).toBe("zi");
    expect(shichenForMinute(60).definition.id).toBe("chou");
  });

  it("hands over on every whole-hour boundary", () => {
    for (let hour = 0; hour < 24; hour += 1) {
      const boundary = hour * 60;
      expect(shichenForMinute(boundary).definition.id).toBe(BY_HOUR[hour]);
      expect(shichenIndexOf(boundary)).toBe(SHICHEN.findIndex((d) => d.id === BY_HOUR[hour]));
      const before = (boundary + 1439) % 1440;
      expect(shichenForMinute(before).definition.id).toBe(BY_HOUR[(hour + 23) % 24]);
    }
  });

  it("splits a watch into 初 and 正 and reports its progress", () => {
    const dawn = shichenForMinute(5 * 60 + 42);
    expect(dawn.definition.label).toBe("卯时");
    expect(dawn.definition.name).toBe("日出");
    expect(dawn.half).toBe("初");
    expect(dawn.progressPercent).toBe(35);
    expect(dawn.summary).toBe("卯时 日出 卯初 · 三刻 · 35%");
    expect(dawn.clockLabel).toBe("05:42");
    expect(dawn.hourRange).toBe("05:00–07:00");
    expect(dawn.title).toContain("05:00–07:00");

    expect(shichenForMinute(5 * 60 + 59).progressPercent).toBe(49);
    expect(shichenForMinute(6 * 60).half).toBe("正");
    expect(shichenForMinute(6 * 60).progressPercent).toBe(50);
    expect(shichenForMinute(6 * 60 + 59).progressPercent).toBe(99);
  });

  it("keeps 子时's halves on the right side of midnight", () => {
    const lateNight = shichenForMinute(23 * 60 + 30);
    expect(lateNight.half).toBe("初");
    expect(lateNight.halfLabel).toBe("子初");
    expect(lateNight.progressPercent).toBe(25);

    const afterMidnight = shichenForMinute(30);
    expect(afterMidnight.half).toBe("正");
    expect(afterMidnight.halfLabel).toBe("子正");
    expect(afterMidnight.progressPercent).toBe(75);
    expect(shichenForMinute(0).halfLabel).toBe("子正");
  });

  it("wraps out-of-range minutes instead of throwing", () => {
    expect(normalizeMinuteOfDay(1440)).toBe(0);
    expect(normalizeMinuteOfDay(-1)).toBe(1439);
    expect(normalizeMinuteOfDay(Number.NaN)).toBe(0);
    expect(shichenForMinute(1440 + 5 * 60).definition.id).toBe("mao");
    expect(shichenForMinute(-60).definition.id).toBe("zi");
  });

  it("has twelve watches, each with its own non-empty glyph", () => {
    expect(SHICHEN).toHaveLength(12);
    const ids = SHICHEN.map((definition) => definition.glyph);
    expect(new Set(ids).size).toBe(12);
    for (const id of ids) expect(id.trim().length).toBeGreaterThan(0);
    expect(SHICHEN.map((definition) => definition.label)).toEqual([
      "子时", "丑时", "寅时", "卯时", "辰时", "巳时",
      "午时", "未时", "申时", "酉时", "戌时", "亥时",
    ]);
    expect(SHICHEN.map((definition) => definition.name)).toEqual([
      "夜半", "鸡鸣", "平旦", "日出", "食时", "隅中",
      "日中", "日昳", "晡时", "日入", "黄昏", "人定",
    ]);
  });


  it("names the quarter of the half-watch on the seven acceptance minutes", () => {
    const cases: [number, string, string][] = [
      [30, "子", "子正 · 三刻"],
      [4 * 60 + 30, "寅", "寅正 · 三刻"],
      [6 * 60, "卯", "卯正 · 一刻"],
      [12 * 60, "午", "午正 · 一刻"],
      [17 * 60 + 35, "酉", "酉初 · 三刻"],
      [22 * 60 + 30, "亥", "亥正 · 三刻"],
      [23 * 60 + 30, "子", "子初 · 三刻"],
    ];
    for (const [minute, branch, label] of cases) {
      const state = shichenForMinute(minute);
      expect(state.definition.branch).toBe(branch);
      expect(state.quarterLabel).toBe(label);
      expect(state.primaryLabel).toBe(`${state.definition.label} · ${state.definition.name}`);
      expect(state.primaryLabel).not.toMatch(/\d{1,2}:\d{2}/);
      expect(quarterIndexOf(minute)).toBe(state.quarterIndex);
      expect(quarterLabelOf(minute)).toBe(label);
    }
  });

  it("keeps 00:30 and 23:30 in 子时 while telling the halves apart", () => {
    expect(shichenIndexOf(30)).toBe(0);
    expect(shichenIndexOf(23 * 60 + 30)).toBe(0);
    expect(shichenForMinute(30).halfLabel).toBe("子正");
    expect(shichenForMinute(23 * 60 + 30).halfLabel).toBe("子初");
    expect(shichenForMinute(30).clockLabel).toBe("00:30");
    expect(shichenForMinute(23 * 60 + 30).clockLabel).toBe("23:30");
  });

  it("prefixes the absolute watch label with the calendar day", () => {
    expect(absoluteShichenLabel(17 * 60 + 35)).toBe("第 1 日 · 酉时 · 日入");
    expect(absoluteShichenLabel(14 * 1440 + 12 * 60)).toBe("第 15 日 · 午时 · 日中");
  });

  it("marks exactly one segment as current and fills only that one", () => {
    const segments = shichenSegments(5 * 60 + 42);
    expect(segments).toHaveLength(12);
    const current = segments.filter((segment) => segment.isCurrent);
    expect(current).toHaveLength(1);
    expect(current[0].definition.id).toBe("mao");
    expect(current[0].progressPercent).toBe(35);
    expect(segments.filter((segment) => !segment.isCurrent).every((s) => s.progressPercent === 0)).toBe(true);
  });
});
