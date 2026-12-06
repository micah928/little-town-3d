import type { CameraPresetId } from "../../render/camera/camera-presets";
import { formatMinuteOfDay } from "../../simulation/clock/clock-types";
import { countdownLabel } from "../events/event-panel-model";

/** One stop on the opening tour; the camera preset is the only render contract. */
export interface OpeningTourStop {
  readonly id: "bridge" | "river" | "pagoda";
  readonly preset: CameraPresetId;
  readonly eyebrow: string;
  readonly title: string;
  readonly detail: string;
  /** How long the stop holds before the tour advances by itself. */
  readonly holdMs: number;
}

export const OPENING_TOUR_STOPS: readonly OpeningTourStop[] = [
  {
    id: "bridge",
    preset: "B",
    eyebrow: "一 · 桥",
    title: "虹桥飞跨",
    detail: "编木拱桥横跨汴河；桥面人声、脚店灯火与过桥舟楫在脚下交叠。",
    holdMs: 7200,
  },
  {
    id: "river",
    preset: "D",
    eyebrow: "二 · 河",
    title: "汴河舟行",
    detail: "从河心顺流望去，两岸临河楼阁、码头泊位与往来舟楫依次展开。",
    holdMs: 7200,
  },
  {
    id: "pagoda",
    preset: "J",
    eyebrow: "三 · 塔",
    title: "梵刹塔影",
    detail: "寺院塔身层层收分；入夜后塔基至塔刹一路亮起，是汴京最高的坐标。",
    holdMs: 7200,
  },
] as const;

export function openingTourStop(index: number): OpeningTourStop | null {
  return OPENING_TOUR_STOPS[index] ?? null;
}

export interface OpeningTourFestival {
  readonly name: string;
  readonly windowCount: number;
  readonly windowIndex: number;
  readonly windowStartMinute: number;
  readonly minutesUntilStart: number;
}

export interface OpeningTourCalendar {
  readonly dateLabel: string;
  readonly termLabel?: string;
  readonly activeFestivals: readonly OpeningTourFestival[];
  readonly nextFestival?: OpeningTourFestival;
}

export interface OpeningTourSummary {
  readonly dateLine: string;
  readonly festivalLine: string;
  readonly festivalNow: boolean;
}

/**
 * One opening line about the day the city actually opens on. It reads the
 * same snapshot the calendar panel uses, so the card cannot promise a
 * festival the scheduler has not booked.
 */
export function openingTourSummary(calendar: OpeningTourCalendar | null | undefined): OpeningTourSummary {
  if (!calendar) return { dateLine: "汴京正在展开", festivalLine: "城中灯火渐次就位", festivalNow: false };
  const dateLine = [calendar.dateLabel, calendar.termLabel].filter((part): part is string => Boolean(part)).join(" · ");
  const active = calendar.activeFestivals[0];
  if (active) {
    const night = active.windowCount > 1 ? `第 ${active.windowIndex + 1}/${active.windowCount} 夜 · ` : "";
    return { dateLine, festivalLine: `今日 ${active.name} · ${night}正在进行`, festivalNow: true };
  }
  const next = calendar.nextFestival;
  if (next) {
    return {
      dateLine,
      festivalLine: `下一场 ${next.name} · ${formatMinuteOfDay(next.windowStartMinute)} 开 · 还有 ${countdownLabel(next.minutesUntilStart)}`,
      festivalNow: false,
    };
  }
  return { dateLine, festivalLine: "今日无节庆 · 可自由观览", festivalNow: false };
}

export const OPENING_TOUR_SEEN_KEY = "lt-opening-tour-v1";
export const OPENING_TOUR_EVENT = "lt-opening-tour";

export interface OpeningTourStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function browserStorage(): OpeningTourStorage | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function openingTourSeen(storage: OpeningTourStorage | null = browserStorage()): boolean {
  try {
    return storage?.getItem(OPENING_TOUR_SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function markOpeningTourSeen(storage: OpeningTourStorage | null = browserStorage()): void {
  try {
    storage?.setItem(OPENING_TOUR_SEEN_KEY, "1");
  } catch {
    // Private-mode storage can throw; the tour still works for this visit.
  }
}

/** `?tour=0` is the QA escape hatch; `?tour=1` replays once and wins over storage. */
export function shouldAutoOpenOpeningTour(search: string, storage: OpeningTourStorage | null = browserStorage()): boolean {
  const params = new URLSearchParams(search);
  const forced = params.get("tour");
  if (forced === "0") return false;
  if (forced === "1") return true;
  return !openingTourSeen(storage);
}

export function requestOpeningTour(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(OPENING_TOUR_EVENT));
}