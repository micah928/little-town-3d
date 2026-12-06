/**
 * 时序回溯 — the panel that lets the city be opened at any date and watch.
 *
 * Two modes share one clock: 时序回溯 keeps the historical calendar and asks
 * for a date, 随今时而行 hands the pace to the wall clock. A hop of a year
 * cannot be replayed minute by minute, so applying a date rebuilds the city at
 * that instant (the store owns that, not this panel).
 */
import { useEffect, useState, type ReactElement } from "react";
import { useSimulationStore } from "../../render/store/useSimulationStore";
import {
  DEFAULT_ALMANAC_SETTINGS,
  type ClockSettings,
  type GregorianDate,
} from "../../simulation/almanac/almanac-types";
import { daysInMonth } from "../../simulation/almanac/gregorian";
import { formatClockTime, formatMinuteOfDay, totalMinutesForWallClock } from "../../simulation/clock";
import { momentLabelOf } from "./shichen";
import "../../styles/stage9-time.css";

const FIRST_YEAR = 1101;
const LAST_YEAR = 2100;
const MINUTES_PER_DAY_LOCAL = 1440;

function clamp(value: number, low: number, high: number): number {
  if (!Number.isFinite(value)) return low;
  return Math.min(high, Math.max(low, Math.round(value)));
}

/** A date the calendar can actually hold: the year range, then the month, then the day. */
export function clampDate(year: number, month: number, day: number): GregorianDate {
  const safeYear = clamp(year, FIRST_YEAR, LAST_YEAR);
  const safeMonth = clamp(month, 1, 12);
  return { year: safeYear, month: safeMonth, day: clamp(day, 1, daysInMonth(safeYear, safeMonth)) };
}

/** 「1101年2月4日」 — the panel's own reading, not the board's. */
export function formatDraftDate(date: GregorianDate): string {
  return `${date.year}年${date.month}月${date.day}日`;
}

export interface TimeTravelPanelProps {
  onClose: () => void;
}

export function TimeTravelPanel({ onClose }: TimeTravelPanelProps): ReactElement {
  const clock = useSimulationStore((state) => state.clock);
  const snapshot = useSimulationStore((state) => state.snapshot);
  const setClockSettings = useSimulationStore((state) => state.setClockSettings);
  const applyTimeTravel = useSimulationStore((state) => state.applyTimeTravel);

  const now = snapshot?.almanac?.date ?? DEFAULT_ALMANAC_SETTINGS.anchor;
  const [mode, setMode] = useState<ClockSettings["mode"]>(clock.mode);
  const [timeZone, setTimeZone] = useState<ClockSettings["timeZone"]>(clock.timeZone);
  const [year, setYear] = useState(String(now.year));
  const [month, setMonth] = useState(String(now.month));
  const [day, setDay] = useState(String(now.day));
  const [minuteOfDay, setMinuteOfDay] = useState(snapshot?.time?.minuteOfDay ?? 0);
  const [note, setNote] = useState<string | null>(null);
  const [wallNow, setWallNow] = useState(() => new Date());

  useEffect(() => {
    if (mode !== "realtime") return undefined;
    const timer = window.setInterval(() => setWallNow(new Date()), 1000);
    return (): void => window.clearInterval(timer);
  }, [mode]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return (): void => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  const yearValue = Number(year);
  const monthValue = Number(month);
  const dayValue = Number(day);
  const hourValue = Math.floor(minuteOfDay / 60);
  const minuteValue = minuteOfDay % 60;
  const draftValid =
    Number.isInteger(yearValue) &&
    Number.isInteger(monthValue) &&
    Number.isInteger(dayValue) &&
    yearValue >= FIRST_YEAR &&
    yearValue <= LAST_YEAR &&
    monthValue >= 1 &&
    monthValue <= 12 &&
    dayValue >= 1 &&
    dayValue <= daysInMonth(yearValue, monthValue) &&
    Number.isInteger(minuteOfDay) &&
    minuteOfDay >= 0 &&
    minuteOfDay < MINUTES_PER_DAY_LOCAL;
  const draft = clampDate(yearValue, monthValue, dayValue);
  const minute = clamp(minuteOfDay, 0, MINUTES_PER_DAY_LOCAL - 1);
  const wallMinute = formatMinuteOfDay(
    totalMinutesForWallClock(wallNow, { ...clock, mode: "realtime", timeZone }),
  );
  const appMinute = snapshot?.time ? formatClockTime(snapshot.time) : "--:--";

  const pickMode = (next: ClockSettings["mode"]): void => {
    setMode(next);
    setNote(null);
  };

  const pickTimeZone = (next: ClockSettings["timeZone"]): void => {
    setTimeZone(next);
    setClockSettings({ ...clock, mode, timeZone: next });
  };

  const apply = (): void => {
    if (mode === "realtime") {
      setClockSettings({ ...clock, mode: "realtime", timeZone });
      setWallNow(new Date());
      setNote("已对齐当前墙钟；实时模式由电脑时钟驱动，暂停与倍速不生效。");
      return;
    }
    if (!draftValid) {
      setNote("日期或时刻不合法：请检查闰年、当月天数，以及 0–23 时 / 0–59 分。");
      return;
    }
    const settings: ClockSettings = { ...clock, mode: "historical", timeZone };
    // One store transaction owns both the clock settings and the rebuild, so the
    // panel never paints a new date over the old city's snapshot.
    const moved = applyTimeTravel(draft, minuteOfDay, settings);
    if (!moved) {
      setNote("这一日无法打开：时钟拒绝了该目标，原有时序仍在运行。");
      return;
    }
    onClose();
  };

  const setHour = (next: number): void => setMinuteOfDay(clamp(next, 0, 23) * 60 + minuteValue);
  const setMinutePart = (next: number): void => setMinuteOfDay(hourValue * 60 + clamp(next, 0, 59));

  return (
    <div className="tt-overlay" role="dialog" aria-modal="true" aria-label="时序回溯">
      <div className="tt-card">
        <div className="tt-head">
          <span className="tt-title">时序回溯</span>
          <button type="button" className="tt-close" aria-label="关闭" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="tt-row">
          <span className="tt-label">行止</span>
          <div className="tt-modes">
            <button
              type="button"
              className={mode === "historical" ? "tt-chip is-active" : "tt-chip"}
              onClick={() => pickMode("historical")}
            >
              时序回溯
            </button>
            <button
              type="button"
              className={mode === "realtime" ? "tt-chip is-active" : "tt-chip"}
              onClick={() => pickMode("realtime")}
            >
              随今时而行
            </button>
          </div>
        </div>

        <div className="tt-row">
          <span className="tt-label">时区</span>
          <div className="tt-modes">
            <button
              type="button"
              className={timeZone === "bianjing" ? "tt-chip is-active" : "tt-chip"}
              onClick={() => pickTimeZone("bianjing")}
            >
              汴京 UTC+8
            </button>
            <button
              type="button"
              className={timeZone === "local" ? "tt-chip is-active" : "tt-chip"}
              onClick={() => pickTimeZone("local")}
            >
              电脑本地
            </button>
          </div>
        </div>

        {mode === "historical" ? (
          <>
            <div className="tt-row">
              <span className="tt-label">年月日</span>
              <div className="tt-fields">
                <input
                  className="tt-num"
                  type="number"
                  inputMode="numeric"
                  aria-label="年"
                  min={FIRST_YEAR}
                  max={LAST_YEAR}
                  value={year}
                  onChange={(event) => setYear(event.target.value)}
                />
                <span className="tt-unit">年</span>
                <input
                  className="tt-num"
                  type="number"
                  inputMode="numeric"
                  aria-label="月"
                  min={1}
                  max={12}
                  value={month}
                  onChange={(event) => setMonth(event.target.value)}
                />
                <span className="tt-unit">月</span>
                <input
                  className="tt-num"
                  type="number"
                  inputMode="numeric"
                  aria-label="日"
                  min={1}
                  max={31}
                  value={day}
                  onChange={(event) => setDay(event.target.value)}
                />
                <span className="tt-unit">日</span>
              </div>
            </div>

            <div className="tt-row">
              <span className="tt-label">时分</span>
              <div className="tt-fields">
                <input
                  className="tt-num"
                  type="number"
                  inputMode="numeric"
                  aria-label="时"
                  min={0}
                  max={23}
                  value={String(hourValue).padStart(2, "0")}
                  onChange={(event) => setHour(Number(event.target.value))}
                />
                <span className="tt-unit">时</span>
                <input
                  className="tt-num"
                  type="number"
                  inputMode="numeric"
                  aria-label="分"
                  min={0}
                  max={59}
                  value={String(minuteValue).padStart(2, "0")}
                  onChange={(event) => setMinutePart(Number(event.target.value))}
                />
                <span className="tt-unit">分</span>
              </div>
            </div>

            <div className="tt-row">
              <span className="tt-label">时辰</span>
              <div className="tt-slider-row">
                <input
                  className="tt-slider"
                  type="range"
                  aria-label="时辰"
                  min={0}
                  max={MINUTES_PER_DAY_LOCAL - 1}
                  step={1}
                  value={minute}
                  onChange={(event) => setMinuteOfDay(Number(event.target.value))}
                />
                <span className="tt-readout">{momentLabelOf(minute)}</span>
              </div>
            </div>
          </>
        ) : (
          <div className="tt-note tt-sync">
            <p>随今时而行：由电脑时钟驱动，暂停与倍速不生效；切回时序回溯才有日期可选。</p>
            <p className="tt-target">应用 {appMinute} · 电脑 {wallMinute} · {timeZone === "bianjing" ? "汴京 UTC+8" : "电脑时区"}</p>
          </div>
        )}

        <div className="tt-foot">
          <span className="tt-target">
            {mode === "historical"
              ? `${draftValid ? formatDraftDate(draft) : "日期待修正"} · ${formatMinuteOfDay(minute)} · ${momentLabelOf(minute)}`
              : "对齐电脑时钟"}
          </span>
          {note ? <span className="tt-warn">{note}</span> : null}
          <button type="button" className="tt-apply" onClick={apply}>
            {mode === "historical" ? "前往此日" : "对齐今时"}
          </button>
        </div>
      </div>
    </div>
  );
}
