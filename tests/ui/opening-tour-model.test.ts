import { describe, expect, it } from "vitest";
import {
  OPENING_TOUR_SEEN_KEY,
  OPENING_TOUR_STOPS,
  markOpeningTourSeen,
  openingTourSeen,
  openingTourStop,
  openingTourSummary,
  shouldAutoOpenOpeningTour,
  type OpeningTourStorage,
} from "../../src/ui/tour/opening-tour-model";

function memoryStorage(): OpeningTourStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value); },
  };
}

describe("opening tour model", () => {
  it("walks three distinct camera landmarks and leaves the overview for the end", () => {
    expect(OPENING_TOUR_STOPS.map((stop) => stop.id)).toEqual(["bridge", "river", "pagoda"]);
    expect(OPENING_TOUR_STOPS.map((stop) => stop.preset)).toEqual(["B", "D", "J"]);
    expect(new Set(OPENING_TOUR_STOPS.map((stop) => stop.preset)).size).toBe(3);
    expect(OPENING_TOUR_STOPS.every((stop) => stop.holdMs >= 7000)).toBe(true);
    expect(openingTourStop(0)?.title).toBe("虹桥飞跨");
    expect(openingTourStop(3)).toBeNull();
  });

  it("names the running festival instead of calling it upcoming", () => {
    const summary = openingTourSummary({
      dateLabel: "八月十五",
      termLabel: "白露",
      activeFestivals: [{ name: "中秋", windowCount: 2, windowIndex: 0, windowStartMinute: 1080, minutesUntilStart: 0 }],
    });
    expect(summary.dateLine).toBe("八月十五 · 白露");
    expect(summary.festivalLine).toBe("今日 中秋 · 第 1/2 夜 · 正在进行");
    expect(summary.festivalNow).toBe(true);
  });

  it("shows the next window with its clock time and countdown", () => {
    const summary = openingTourSummary({
      dateLabel: "腊月三十",
      activeFestivals: [],
      nextFestival: { name: "元日", windowCount: 1, windowIndex: 0, windowStartMinute: 300, minutesUntilStart: 90 },
    });
    expect(summary.festivalLine).toBe("下一场 元日 · 05:00 开 · 还有 1 小时 30 分");
    expect(summary.festivalNow).toBe(false);
  });

  it("falls back cleanly when the calendar is not ready or has no festival", () => {
    expect(openingTourSummary(null).dateLine).toBe("汴京正在展开");
    expect(openingTourSummary({ dateLabel: "八月十六", activeFestivals: [] }).festivalLine).toBe("今日无节庆 · 可自由观览");
  });

  it("remembers the tour and lets the query override storage", () => {
    const storage = memoryStorage();
    expect(openingTourSeen(storage)).toBe(false);
    markOpeningTourSeen(storage);
    expect(storage.data.get(OPENING_TOUR_SEEN_KEY)).toBe("1");
    expect(openingTourSeen(storage)).toBe(true);
    expect(shouldAutoOpenOpeningTour("", storage)).toBe(false);
    expect(shouldAutoOpenOpeningTour("?tour=0", storage)).toBe(false);
    expect(shouldAutoOpenOpeningTour("?tour=1", storage)).toBe(true);
    const fresh = memoryStorage();
    expect(shouldAutoOpenOpeningTour("?tour=0", fresh)).toBe(false);
    expect(shouldAutoOpenOpeningTour("?from=share", fresh)).toBe(true);
  });
});