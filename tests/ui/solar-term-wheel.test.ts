/**
 * 二十四节气环 — a pure reading of `currentTerm`, `daysIntoTerm` and
 * `daysToNextTerm`, so it is tested as a rendered tree Node can read without a
 * DOM. The countdown is the point: term days the caller did not report stay
 * silent, day 0 reads 今日交节, and every other day repeats the real number of
 * days left instead of assuming a fifteen-day term.
 */
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MINUTES_PER_DAY } from "../../src/simulation/calendar/calendar-types";
import { almanacAt } from "../../src/simulation/almanac";
import {
  DEFAULT_ALMANAC_SETTINGS,
  type GregorianDate,
  type SolarTermMoment,
} from "../../src/simulation/almanac/almanac-types";
import { dayNumber } from "../../src/simulation/almanac/gregorian";
import { solarTermsOfYear } from "../../src/simulation/almanac/solar-terms";
import {
  SolarTermWheel,
  type SolarTermWheelProps,
} from "../../src/ui/calendar/SolarTermWheel";

/** A day deep enough into a term that no boundary can explain the number. */
const DAYS_INTO_TERM = 3;

function markup(overrides: Partial<SolarTermWheelProps> = {}): string {
  return renderToStaticMarkup(
    SolarTermWheel({
      currentTerm: "立春",
      season: "spring",
      daysIntoTerm: 3,
      daysToNextTerm: 12,
      ...overrides,
    }),
  );
}

function countOf(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

/** Civil days between two dated readings — a term opening, today, the next term. */
function daysBetween(from: { date: GregorianDate }, to: { date: GregorianDate }): number {
  return dayNumber(to.date) - dayNumber(from.date);
}

interface TermPair {
  from: SolarTermMoment;
  to: SolarTermMoment;
  days: number;
}

const TERMS_1101 = solarTermsOfYear(1101, DEFAULT_ALMANAC_SETTINGS);

/** The first consecutive pair of 1101 whose openings stand `days` apart. */
function pairSpanning(days: number): TermPair {
  for (let index = 0; index + 1 < TERMS_1101.length; index += 1) {
    const from = TERMS_1101[index];
    const to = TERMS_1101[index + 1];
    if (!from || !to) continue;
    const span = daysBetween(from, to);
    if (span === days) return { from, to, days: span };
  }
  throw new Error("1101 年没有跨 " + days + " 天的节气");
}

describe("二十四节气环", () => {
  it("只在交节当日说今日交节", () => {
    const html = markup({ daysIntoTerm: 0, daysToNextTerm: 15 });
    expect(html).toContain("今日交节");
    expect(html).not.toContain("距下一气");
  });

  it("最后一日只剩一日", () => {
    const html = markup({ daysIntoTerm: 13, daysToNextTerm: 1 });
    expect(html).toContain("距下一气 1 日");
    expect(html).not.toContain("今日交节");
    expect(html).not.toContain("明日交节");
  });

  it("倒计时读传入的真值而非十五日减法", () => {
    expect(markup({ daysIntoTerm: 1, daysToNextTerm: 13 })).toContain("距下一气 13 日");
    expect(markup({ daysIntoTerm: 9, daysToNextTerm: 4 })).toContain("距下一气 4 日");
    expect(markup({ daysIntoTerm: 15, daysToNextTerm: 2 })).toContain("距下一气 2 日");
  });

  it("任一参数缺失就不给断言", () => {
    const silent = [
      markup({ daysToNextTerm: undefined }),
      markup({ daysIntoTerm: undefined, daysToNextTerm: 6 }),
      markup({ daysIntoTerm: undefined, daysToNextTerm: undefined }),
    ];
    for (const html of silent) {
      expect(html).not.toContain("今日交节");
      expect(html).not.toContain("距下一气");
      expect(html).not.toContain("st-wheel__countdown");
    }
  });

  it("剩余日数下界一日", () => {
    expect(markup({ daysIntoTerm: 5, daysToNextTerm: 0 })).toContain("距下一气 1 日");
    expect(markup({ daysIntoTerm: 5, daysToNextTerm: -3 })).toContain("距下一气 1 日");
  });

  it("二十四刻度与当前节气高亮都在", () => {
    const html = markup();
    expect(countOf(html, "st-wheel__tick")).toBe(24);
    expect(countOf(html, "st-wheel__term is-current")).toBe(1);
    expect(countOf(html, "st-wheel__halo")).toBe(1);
    expect(html).toContain("二十四节气 · 当前 立春");
  });

  it("节令当日的历书数据能真的读到今日交节", () => {
    const opening = almanacAt(0, DEFAULT_ALMANAC_SETTINGS);
    expect(opening.daysIntoTerm).toBe(0);
    const left = daysBetween(opening, opening.nextTerm);
    const html = markup({
      currentTerm: opening.term,
      season: opening.season,
      daysIntoTerm: opening.daysIntoTerm,
      daysToNextTerm: left,
    });
    expect(html).toContain("今日交节");
  });

  it("下一气开始的前一分钟只剩一日", () => {
    const opening = almanacAt(0, DEFAULT_ALMANAC_SETTINGS);
    const lastMinute = almanacAt(opening.nextTerm.startMinute - 1, DEFAULT_ALMANAC_SETTINGS);
    const left = daysBetween(lastMinute, lastMinute.nextTerm);
    expect(left).toBe(1);
    const html = markup({
      currentTerm: lastMinute.term,
      season: lastMinute.season,
      daysIntoTerm: lastMinute.daysIntoTerm,
      daysToNextTerm: left,
    });
    expect(html).not.toContain("今日交节");
    expect(html).toContain("距下一气 1 日");
  });

  it.each([14, 16])("实际跨 %i 天的节气读真实剩余日数", (span) => {
    const pair = pairSpanning(span);
    const day = pair.from.startMinute + DAYS_INTO_TERM * MINUTES_PER_DAY;
    const inside = almanacAt(day, DEFAULT_ALMANAC_SETTINGS);
    expect(inside.term).toBe(pair.from.term);
    expect(inside.daysIntoTerm).toBe(DAYS_INTO_TERM);
    const left = daysBetween(inside, inside.nextTerm);
    expect(left).toBe(span - DAYS_INTO_TERM);
    expect(left).not.toBe(15 - DAYS_INTO_TERM);
    const html = markup({
      currentTerm: inside.term,
      season: inside.season,
      daysIntoTerm: inside.daysIntoTerm,
      daysToNextTerm: left,
    });
    expect(html).toContain("距下一气 " + left + " 日");

    const closing = almanacAt(pair.to.startMinute - 1, DEFAULT_ALMANAC_SETTINGS);
    expect(closing.daysIntoTerm).toBe(span - 1);
    expect(daysBetween(closing, closing.nextTerm)).toBe(1);

    const next = almanacAt(pair.to.startMinute, DEFAULT_ALMANAC_SETTINGS);
    expect(next.daysIntoTerm).toBe(0);
    expect(
      markup({
        currentTerm: next.term,
        season: next.season,
        daysIntoTerm: next.daysIntoTerm,
        daysToNextTerm: daysBetween(next, next.nextTerm),
      }),
    ).toContain("今日交节");
  });

  it("只作装饰的环不点节气、也不倒计时", () => {
    const html = renderToStaticMarkup(SolarTermWheel({}));
    expect(countOf(html, "st-wheel__tick")).toBe(24);
    expect(countOf(html, "st-wheel__term is-current")).toBe(0);
    expect(countOf(html, "st-wheel__halo")).toBe(0);
    expect(html).not.toContain("st-wheel__countdown");
    expect(html).toContain("二十四节气");
  });
});
