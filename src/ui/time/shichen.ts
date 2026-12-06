/**
 * 十二时辰 — the old two-hour watch cycle, derived from the same minute-of-day
 * the clock publishes. Pure data plus pure functions: no store, no renderer, no
 * React. The strip and the badge take a number and draw it.
 */
import { MINUTES_PER_DAY, formatMinuteOfDay as formatClockMinute } from "../../simulation/clock/clock-types";

export type ShichenId =
  | "zi"
  | "chou"
  | "yin"
  | "mao"
  | "chen"
  | "si"
  | "wu"
  | "wei"
  | "shen"
  | "you"
  | "xu"
  | "hai";

export type ShichenHalf = "初" | "正";

/** Ids of the ink-line drawings shared with `ShichenBadge.tsx`. */
export type ShichenGlyphId =
  | "moon-stars"
  | "rooster-crow"
  | "distant-ridges"
  | "first-sun"
  | "cooking-smoke"
  | "sundial-shadow"
  | "high-sun"
  | "slanting-sun"
  | "evening-glow"
  | "setting-sun"
  | "moon-shadow"
  | "night-lamp";

export interface ShichenDefinition {
  id: ShichenId;
  /** 0 … 11, 子时 first — the order a day is told in, not the clock's. */
  index: number;
  /** The earthly branch, 子 … 亥. */
  branch: string;
  /** 子时 … 亥时. */
  label: string;
  /** 夜半 … 人定, the traditional name of the watch. */
  name: string;
  /** Id of the ink-line glyph in `ShichenBadge.tsx`. */
  glyph: ShichenGlyphId;
  /** Minute of day the block opens; 子时 opens at 23:00 and wraps midnight. */
  startMinute: number;
  /** Modern clock range, an aid only — never the primary reading. */
  hourRange: string;
}

export const MINUTES_PER_SHICHEN = 120;
export const MINUTES_PER_HALF = MINUTES_PER_SHICHEN / 2;
export const MINUTES_PER_QUARTER = MINUTES_PER_HALF / 4;

/** One、two、three、four of a half-watch, each fifteen minutes long. */
export const QUARTER_LABELS = ["一刻", "二刻", "三刻", "四刻"] as const;

function quarterForElapsed(elapsedMinutes: number): number {
  return Math.min(3, Math.floor((elapsedMinutes % MINUTES_PER_HALF) / MINUTES_PER_QUARTER));
}

export const SHICHEN: readonly ShichenDefinition[] = [
  { id: "zi", index: 0, branch: "子", label: "子时", name: "夜半", glyph: "moon-stars", startMinute: 23 * 60, hourRange: "23:00–01:00" },
  { id: "chou", index: 1, branch: "丑", label: "丑时", name: "鸡鸣", glyph: "rooster-crow", startMinute: 1 * 60, hourRange: "01:00–03:00" },
  { id: "yin", index: 2, branch: "寅", label: "寅时", name: "平旦", glyph: "distant-ridges", startMinute: 3 * 60, hourRange: "03:00–05:00" },
  { id: "mao", index: 3, branch: "卯", label: "卯时", name: "日出", glyph: "first-sun", startMinute: 5 * 60, hourRange: "05:00–07:00" },
  { id: "chen", index: 4, branch: "辰", label: "辰时", name: "食时", glyph: "cooking-smoke", startMinute: 7 * 60, hourRange: "07:00–09:00" },
  { id: "si", index: 5, branch: "巳", label: "巳时", name: "隅中", glyph: "sundial-shadow", startMinute: 9 * 60, hourRange: "09:00–11:00" },
  { id: "wu", index: 6, branch: "午", label: "午时", name: "日中", glyph: "high-sun", startMinute: 11 * 60, hourRange: "11:00–13:00" },
  { id: "wei", index: 7, branch: "未", label: "未时", name: "日昳", glyph: "slanting-sun", startMinute: 13 * 60, hourRange: "13:00–15:00" },
  { id: "shen", index: 8, branch: "申", label: "申时", name: "晡时", glyph: "evening-glow", startMinute: 15 * 60, hourRange: "15:00–17:00" },
  { id: "you", index: 9, branch: "酉", label: "酉时", name: "日入", glyph: "setting-sun", startMinute: 17 * 60, hourRange: "17:00–19:00" },
  { id: "xu", index: 10, branch: "戌", label: "戌时", name: "黄昏", glyph: "moon-shadow", startMinute: 19 * 60, hourRange: "19:00–21:00" },
  { id: "hai", index: 11, branch: "亥", label: "亥时", name: "人定", glyph: "night-lamp", startMinute: 21 * 60, hourRange: "21:00–23:00" },
];

/** Wraps into [0, 1440); a non-finite value falls back to midnight. */
export function normalizeMinuteOfDay(minuteOfDay: number): number {
  if (!Number.isFinite(minuteOfDay)) return 0;
  const whole = Math.floor(minuteOfDay);
  return ((whole % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
}

/**
 * 子时 straddles midnight, so the watch index is the clock shifted by one block:
 * 23:00 … 00:59 is index 0, 01:00 … 02:59 is index 1, and so on.
 */
export function shichenIndexOf(minuteOfDay: number): number {
  const minute = normalizeMinuteOfDay(minuteOfDay);
  return Math.floor(((minute + MINUTES_PER_HALF) % MINUTES_PER_DAY) / MINUTES_PER_SHICHEN);
}

/** Same HH:MM as the simulation clock publishes; one formatter for the app. */
export function formatMinuteOfDay(minuteOfDay: number): string {
  return formatClockMinute(minuteOfDay);
}

export interface ShichenState {
  /** Normalised minute of day, [0, 1440). */
  minuteOfDay: number;
  definition: ShichenDefinition;
  index: number;
  half: ShichenHalf;
  /** 卯初 / 卯正 … */
  halfLabel: string;
  /** Quarter inside the current half, 0 … 3; 一刻 … 四刻. */
  quarterIndex: number;
  /** 卯初 · 三刻 — the primary watch reading. */
  quarterLabel: string;
  /** 卯时 · 日出 — watch and traditional name, without modern clock digits. */
  primaryLabel: string;
  /** Minutes already spent inside the two-hour block, 0 … 119. */
  elapsedMinutes: number;
  /** Share of the block that has passed, 0 … 99. */
  progressPercent: number;
  /** HH:MM inside the block, for hover/technical use only. */
  clockLabel: string;
  hourRange: string;
  /** 「卯时 日出 卯初 · 35%」 — the one-line reading. */
  summary: string;
  /** Hover text; carries the modern clock range. */
  title: string;
}

export function shichenForMinute(minuteOfDay: number): ShichenState {
  const minute = normalizeMinuteOfDay(minuteOfDay);
  const index = shichenIndexOf(minute);
  const definition = SHICHEN[index];
  const elapsedMinutes =
    ((minute - definition.startMinute) % MINUTES_PER_DAY + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const half: ShichenHalf = elapsedMinutes < MINUTES_PER_HALF ? "初" : "正";
  const halfLabel = `${definition.branch}${half}`;
  const quarterIndex = quarterForElapsed(elapsedMinutes);
  const quarterLabel = `${halfLabel} · ${QUARTER_LABELS[quarterIndex]}`;
  const primaryLabel = `${definition.label} · ${definition.name}`;
  const progressPercent = Math.min(
    99,
    Math.floor((elapsedMinutes / MINUTES_PER_SHICHEN) * 100),
  );
  const clockLabel = formatMinuteOfDay(minute);
  return {
    minuteOfDay: minute,
    definition,
    index,
    half,
    halfLabel,
    quarterIndex,
    quarterLabel,
    primaryLabel,
    elapsedMinutes,
    progressPercent,
    clockLabel,
    hourRange: definition.hourRange,
    summary: `${definition.label} ${definition.name} ${quarterLabel} · ${progressPercent}%`,
    title: `${definition.label} · ${definition.name} · ${quarterLabel} · ${clockLabel} · ${definition.hourRange}`,
  };
}

/** Quarter inside the current half, 0 … 3; exposed for callers that need it alone. */
export function quarterIndexOf(minuteOfDay: number): number {
  return shichenForMinute(minuteOfDay).quarterIndex;
}

/** 酉初 · 三刻 — a pure watch label with no modern clock digits. */
export function quarterLabelOf(minuteOfDay: number): string {
  return shichenForMinute(minuteOfDay).quarterLabel;
}

/** 卯正二刻 — half and quarter run together, for sunrise and sunset readings. */
export function momentLabelOf(minuteOfDay: number): string {
  const state = shichenForMinute(minuteOfDay);
  return `${state.halfLabel}${QUARTER_LABELS[state.quarterIndex]}`;
}

/** 第 15 日 · 酉时 · 日入 — for event rows that may sit on another day. */
export function absoluteShichenLabel(totalMinutes: number): string {
  const safe = Number.isFinite(totalMinutes) ? Math.floor(totalMinutes) : 0;
  const day = Math.floor(safe / MINUTES_PER_DAY) + 1;
  const rest = ((safe % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return `第 ${day} 日 · ${shichenForMinute(rest).primaryLabel}`;
}

export interface ShichenSegment {
  definition: ShichenDefinition;
  isCurrent: boolean;
  /** 0 … 99 inside the segment; 0 for the eleven that are not running. */
  progressPercent: number;
}

/** The twelve segments of the scroll, in watch order. */
export function shichenSegments(minuteOfDay: number): ShichenSegment[] {
  const state = shichenForMinute(minuteOfDay);
  return SHICHEN.map((definition) => ({
    definition,
    isCurrent: definition.id === state.definition.id,
    progressPercent: definition.id === state.definition.id ? state.progressPercent : 0,
  }));
}
