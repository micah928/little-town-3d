/**
 * 汴京历书 — the board is a pure reading of `AlmanacSnapshot`, so it is tested
 * as a rendered tree: the view is hook-free, which lets Node read its text
 * without a DOM. Only the two interactive leaves are driven by their own props.
 */
import { describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  AlmanacBoardView,
  daysUntilNextTerm,
  formatGregorian,
  formatLunar,
  type AlmanacBoardViewProps,
} from "../../src/ui/almanac/AlmanacBoard";
import { ShichenAxis } from "../../src/ui/almanac/ShichenAxis";
import { TermDetailCard } from "../../src/ui/almanac/TermDetailCard";
import { formatMinuteOfDay } from "../../src/ui/time/shichen";
import { TERM_NOTES } from "../../src/ui/almanac/term-notes";
import {
  LUNAR_UNAVAILABLE_REASON,
  type AlmanacSnapshot,
} from "../../src/simulation/almanac/almanac-types";

const SNAPSHOT: AlmanacSnapshot = {
  date: { year: 1101, month: 2, day: 4 },
  weekday: 0,
  ganzhiYear: "辛巳",
  zodiac: "蛇",
  lunar: {
    available: true,
    year: 1100,
    month: 3,
    day: 7,
    isLeapMonth: false,
    yearLabel: "庚辰年",
    monthLabel: "三月",
    dayLabel: "初七",
  },
  term: "立春",
  termStartedOn: { year: 1101, month: 2, day: 4 },
  daysIntoTerm: 0,
  nextTerm: { term: "雨水", date: { year: 1101, month: 2, day: 19 }, startMinute: 0 },
  sun: { sunrise: 342, sunset: 1127, daylightMinutes: 785 },
  moon: { phase: 0.07, illumination: 0.05, waxing: true },
  season: "spring",
  seasonDay: 1,
};

const WEATHER = { condition: "light-rain", label: "雨", temperatureC: 8.6 };

function view(overrides: Partial<AlmanacBoardViewProps> = {}): ReactElement {
  return AlmanacBoardView({
    almanac: SNAPSHOT,
    weather: WEATHER,
    minuteOfDay: 1110,
    openTerm: null,
    onTermClose: () => undefined,
    ...overrides,
  });
}

/** Plain readable text of a rendered tree — markup and entities removed. */
function textOf(element: ReactElement): string {
  return renderToStaticMarkup(element)
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function findElement(
  node: ReactNode,
  predicate: (element: ReactElement) => boolean,
): ReactElement | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = findElement(child, predicate);
      if (hit !== null) return hit;
    }
    return null;
  }
  if (!isValidElement(node)) return null;
  if (predicate(node)) return node;
  const props = node.props as { children?: ReactNode };
  return findElement(props.children, predicate);
}

function findByClass(root: ReactElement, className: string): ReactElement | null {
  return findElement(root, (element) => {
    const props = element.props as { className?: unknown };
    return props.className === className;
  });
}

type Clickable = { onClick?: () => void };

/** 子 … 亥, copied from the brief so the test cannot agree with the source by accident. */
const WATCH_PAIRS: readonly (readonly [number, string, string])[] = [
  [30, "子时", "枕月·念念"],
  [150, "丑时", "辞忧·眠眠"],
  [270, "寅时", "寻安·晓棠"],
  [390, "卯时", "清宁·沐晞"],
  [510, "辰时", "向光·朝露"],
  [630, "巳时", "舒晴·隅中"],
  [750, "午时", "安暖·亭午"],
  [870, "未时", "安禾·未央"],
  [990, "申时", "云悠·夕照"],
  [1110, "酉时", "暮安·听晚"],
  [1230, "戌时", "星念·云深"],
  [1350, "亥时", "眠梦·予安"],
];

describe("十二时辰双名", () => {
  for (const [minuteOfDay, label, alias] of WATCH_PAIRS) {
    it(`${label} 读作 ${alias}`, () => {
      expect(textOf(view({ minuteOfDay }))).toContain(`${label} ${alias}`);
    });
  }

  it("十二个时辰的双名互不相同", () => {
    const aliases = WATCH_PAIRS.map((row) => row[2]);
    expect(new Set(aliases).size).toBe(12);
  });
});

describe("上行 · 时辰与天光", () => {
  it("酉时那一行读作 时辰双名 · 日出 · 日落 · 天候", () => {
    const line = textOf(view({ minuteOfDay: 1110 }));
    expect(line).toContain("酉时 暮安·听晚");
    expect(line).toContain("日出 卯初三刻");
    expect(line).toContain("日落 酉正四刻");
    expect(line).toContain("雨 9°");
  });

  it("日出日落只说时辰，不出现 06:12 这类现代时钟", () => {
    for (let minuteOfDay = 0; minuteOfDay < 1440; minuteOfDay += 15) {
      // the line now carries one clock of its own — the running minute; lift exactly
      // that one out and the sun times still have to speak in 刻 alone
      const line = textOf(view({ minuteOfDay })).replace(formatMinuteOfDay(minuteOfDay), "");
      expect(line).not.toMatch(/\d{1,2}:\d{2}/);
      expect(line).not.toMatch(/[０-９]{1,2}:[０-９]{2}/);
    }
  });

  it("温度四舍五入成整数度", () => {
    expect(textOf(view({ weather: { condition: "clear", label: "晴", temperatureC: 21.4 } })))
      .toContain("晴 21°");
    expect(textOf(view({ weather: { condition: "fog", label: "雾", temperatureC: 6.5 } })))
      .toContain("雾 7°");
  });

  it("天候与地名里没有 Emoji", () => {
    expect(textOf(view())).not.toMatch(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u);
  });
});

describe("下行 · 极淡纸色", () => {
  it("公历用快照自己的星期", () => {
    expect(formatGregorian(SNAPSHOT)).toBe("1101年2月4日 星期日");
    expect(textOf(view())).toContain("1101年2月4日 星期日");
  });

  it("农历读作月日合写", () => {
    expect(formatLunar(SNAPSHOT.lunar)).toBe("三月初七");
    expect(textOf(view())).toContain("三月初七");
  });

  it("农历不可用时原样显示 reason", () => {
    const unavailable: AlmanacSnapshot = {
      ...SNAPSHOT,
      lunar: { available: false, reason: LUNAR_UNAVAILABLE_REASON },
    };
    expect(formatLunar(unavailable.lunar)).toBe(LUNAR_UNAVAILABLE_REASON);
    expect(textOf(view({ almanac: unavailable }))).toContain(LUNAR_UNAVAILABLE_REASON);
  });

  it("节气行写着当前节气", () => {
    expect(textOf(view())).toContain("立春");
  });
});

describe("节气详情", () => {
  it("点节气按钮把节气交给调用方", () => {
    const onTermSelect = vi.fn();
    const button = findElement(view({ onTermSelect }), (element) => {
      const props = element.props as Record<string, unknown>;
      return props["data-alm-term"] === "立春";
    });
    expect(button).not.toBeNull();
    (button as ReactElement<Clickable>).props.onClick?.();
    expect(onTermSelect).toHaveBeenCalledWith("立春");
  });

  it("展开的卡片给出名称、物候与距下一节气天数", () => {
    const card = TermDetailCard({
      term: SNAPSHOT.term,
      nextTerm: SNAPSHOT.nextTerm.term,
      daysToNextTerm: daysUntilNextTerm(SNAPSHOT),
      onClose: () => undefined,
    });
    const text = textOf(card);
    expect(text).toContain("立春");
    expect(text).toContain("第 1 节 · 距雨水 15 日");
    expect(text).toContain(TERM_NOTES["立春"]);
  });

  it("距下一节气的天数由两个日期相减，最少一日，可跨年", () => {
    expect(daysUntilNextTerm(SNAPSHOT)).toBe(15);
    const sameDay: AlmanacSnapshot = {
      ...SNAPSHOT,
      nextTerm: { term: "雨水", date: { year: 1101, month: 2, day: 4 }, startMinute: 0 },
    };
    expect(daysUntilNextTerm(sameDay)).toBe(1);
    const yearEnd: AlmanacSnapshot = {
      ...SNAPSHOT,
      date: { year: 1101, month: 12, day: 31 },
      nextTerm: { term: "立春", date: { year: 1102, month: 2, day: 4 }, startMinute: 0 },
    };
    expect(daysUntilNextTerm(yearEnd)).toBe(35);
  });

  it("点遮罩关闭，点卡片本身不关闭", () => {
    const onClose = vi.fn();
    const card = TermDetailCard({
      term: "立春",
      nextTerm: "雨水",
      daysToNextTerm: 15,
      onClose,
    });
    const backdrop = findByClass(card, "alm-term-backdrop");
    expect(backdrop).not.toBeNull();
    (backdrop as ReactElement<Clickable>).props.onClick?.();
    expect(onClose).toHaveBeenCalledTimes(1);

    const dialog = findByClass(card, "alm-term-card");
    expect(dialog).not.toBeNull();
    const stopPropagation = vi.fn();
    (dialog as ReactElement<{ onClick?: (event: { stopPropagation: () => void }) => void }>)
      .props.onClick?.({ stopPropagation });
    expect(stopPropagation).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("卡片只在展开时出现", () => {
    const cardIn = (openTerm: AlmanacBoardViewProps["openTerm"]): boolean =>
      findElement(view({ openTerm }), (element) => element.type === TermDetailCard) !== null;
    expect(cardIn(null)).toBe(false);
    expect(cardIn("立春")).toBe(true);
    expect(textOf(view({ openTerm: "立春" }))).toContain(TERM_NOTES["立春"]);
  });
});

describe("收起态", () => {
  it("collapsed 只留上行最左的时辰标签", () => {
    const line = textOf(view({ collapsed: true }));
    expect(line).toBe("酉时 暮安·听晚");
  });

  it("收起时不给折叠按钮时不渲染任何按钮", () => {
    expect(findElement(view({ collapsed: true }), (element) => element.type === "button"))
      .toBeNull();
  });

  it("展开时折叠按钮把动作交回调用方", () => {
    const onToggleCollapsed = vi.fn();
    const root = view({ onToggleCollapsed });
    const button = findElement(root, (element) => {
      const props = element.props as Record<string, unknown>;
      return props["aria-label"] === "收起历书";
    });
    expect(button).not.toBeNull();
    (button as ReactElement<Clickable>).props.onClick?.();
    expect(onToggleCollapsed).toHaveBeenCalledTimes(1);
  });
});
describe("上行 · 十二时辰进度轴", () => {
  it("把与文字行同一枚时刻、同一份日出日落交给轴", () => {
    const axis = findElement(view({ minuteOfDay: 1055 }), (element) => element.type === ShichenAxis);
    expect(axis).not.toBeNull();
    const props = (axis as ReactElement).props as Record<string, unknown>;
    expect(props.minuteOfDay).toBe(1055);
    expect(props.sunriseMinute).toBe(SNAPSHOT.sun.sunrise);
    expect(props.sunsetMinute).toBe(SNAPSHOT.sun.sunset);
  });

  it("展开态画出轴，并把 onSeekMinute 原样透传", () => {
    const onSeekMinute = vi.fn();
    const markup = renderToStaticMarkup(view({ minuteOfDay: 1055, onSeekMinute }));
    expect(markup).toContain(`role="slider"`);
    expect(markup).toContain(`aria-valuemin="0"`);
    expect(markup).toContain(`aria-valuemax="1439"`);
    expect(markup).toContain(`aria-valuenow="1055"`);
    expect(markup).toContain(`aria-readonly="false"`);
    expect(markup.match(/data-axis-segment=/g)).toHaveLength(12);
    const axis = findElement(view({ onSeekMinute }), (element) => element.type === ShichenAxis);
    expect((axis as ReactElement).props.onSeekMinute).toBe(onSeekMinute);
  });

  it("没有 onSeekMinute 时轴只读", () => {
    expect(renderToStaticMarkup(view({ minuteOfDay: 1055 }))).toContain(`aria-readonly="true"`);
  });

  it("HH:MM 与十二时辰双名并列，全天只出现一次", () => {
    const line = textOf(view({ minuteOfDay: 1055 }));
    expect(line).toContain("酉时 暮安·听晚 17:35");
    expect(line.match(/\d{1,2}:\d{2}/g)).toEqual(["17:35"]);
  });

  it("折叠态只有一行字，没有轴也没有时刻", () => {
    const folded = view({ collapsed: true, minuteOfDay: 1055 });
    expect(textOf(folded)).toBe("酉时 暮安·听晚");
    expect(renderToStaticMarkup(folded)).not.toContain("alm-axis");
    expect(findElement(folded, (element) => element.type === ShichenAxis)).toBeNull();
  });
});
