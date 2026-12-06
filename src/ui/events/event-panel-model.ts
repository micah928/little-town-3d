import { formatMinuteOfDay } from "../../simulation/clock/clock-types";
import { MINUTES_PER_DAY } from "../../simulation/calendar/calendar-types";
import { shichenForMinute } from "../time/shichen";
import type { FestivalActivityKind } from "../../simulation/events/festival-activity";
import type {
  CityEventCategory,
  CityEventStatus,
  CityEventView,
  EventHistoryEntry,
} from "../../simulation/events/event-types";

/** Visitor-facing names for the behaviour a festival assigns to walkers. */
export const FESTIVAL_ACTIVITY_LABELS: Record<FestivalActivityKind, string> = {
  "family-reunion": "守岁",
  "new-year-visit": "拜年",
  "lantern-watch": "观灯",
  "dragon-boat-prepare": "包粽",
  "dragon-boat-watch": "观赛",
  "moon-watch": "赏月",
  "spring-outing": "踏青",
  "qixi-wish": "乞巧",
  "ghost-lantern": "放河灯",
  "double-ninth-climb": "登高",
  "winter-solstice-visit": "贺冬",
};

/** Labels live here, not in the simulation: the manager only stores codes. */
export const EVENT_STATUS_LABELS: Record<CityEventStatus, string> = {
  scheduled: "已排期",
  preparing: "筹备中",
  announced: "已公布",
  active: "进行中",
  peak: "高峰",
  "winding-down": "收尾",
  completed: "结束",
  archived: "归档",
  paused: "暂停",
  postponed: "延期",
  cancelled: "取消",
  interrupted: "中断",
  failed: "失败",
};

export const EVENT_CATEGORY_LABELS: Record<CityEventCategory, string> = {
  festival: "节庆",
  seasonal: "时令",
  market: "市集",
  religious: "宗教",
  commercial: "商业",
  public: "公共",
  transport: "运输",
  environmental: "环境",
  incident: "意外",
};

/** 「第 1 天 17:00」; day numbers start at one like the clock does. */
export function clockLabel(totalMinutes: number): string {
  const minute = Math.max(0, Math.floor(totalMinutes));
  const day = Math.floor(minute / MINUTES_PER_DAY) + 1;
  return `第 ${day} 天 ${formatMinuteOfDay(minute)}`;
}

/** A window that may cross midnight, so the reader sees both days. */
export function eventWindowLabel(start: number, end: number): string {
  return `${clockLabel(start)} → ${clockLabel(end)}`;
}

/** The same window in watches, for the card face; modern clock stays in titles. */
export function shichenWindowLabel(start: number, end: number): string {
  const open = shichenForMinute(start % MINUTES_PER_DAY);
  const close = shichenForMinute(end % MINUTES_PER_DAY);
  const closesNextDay = Math.floor(end / MINUTES_PER_DAY) > Math.floor(start / MINUTES_PER_DAY);
  return `${open.primaryLabel} → ${close.primaryLabel}${closesNextDay ? "（次日）" : ""}`;
}

/** 0 before the window, 1 after it; used for the bar under a live event. */
export function eventProgress(view: Pick<CityEventView, "start" | "end">, atMinute: number): number {
  const span = view.end - view.start;
  if (!(span > 0)) return 0;
  return Math.min(1, Math.max(0, (atMinute - view.start) / span));
}

/** 「3 天 4 小时」 style, whole units only — a countdown never shows seconds. */
export function countdownLabel(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  if (total <= 0) return "现在";
  const days = Math.floor(total / MINUTES_PER_DAY);
  const hours = Math.floor((total % MINUTES_PER_DAY) / 60);
  const mins = total % 60;
  if (days > 0) return hours > 0 ? `${days} 天 ${hours} 小时` : `${days} 天`;
  if (hours > 0) return mins > 0 ? `${hours} 小时 ${mins} 分` : `${hours} 小时`;
  return `${mins} 分钟`;
}

export interface EventCountRow {
  key: CityEventStatus;
  label: string;
  value: number;
}

/** The four numbers the event panel leads with, in lifecycle order. */
export function countRows(counts: Record<CityEventStatus, number>): EventCountRow[] {
  return [
    { key: "scheduled" as CityEventStatus, label: "已排期", value: counts.scheduled + counts.postponed },
    { key: "preparing" as CityEventStatus, label: "筹备中", value: counts.preparing + counts.announced },
    { key: "active" as CityEventStatus, label: "进行中", value: counts.active + counts.peak + counts["winding-down"] },
    { key: "completed" as CityEventStatus, label: "已结束", value: counts.completed + counts.archived },
  ];
}

export interface HistoryRow {
  id: string;
  name: string;
  statusLabel: string;
  window: string;
  windowTitle: string;
  participants: number;
}

export function historyRows(entries: readonly EventHistoryEntry[], limit = 6): HistoryRow[] {
  return entries
    .slice(-limit)
    .reverse()
    .map((entry) => ({
      id: entry.eventId,
      name: entry.name,
      statusLabel: EVENT_STATUS_LABELS[entry.status],
      window: shichenWindowLabel(entry.scheduledStart, entry.scheduledEnd),
      windowTitle: eventWindowLabel(entry.scheduledStart, entry.scheduledEnd),
      participants: entry.participants,
    }));
}
