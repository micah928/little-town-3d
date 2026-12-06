import { useState } from "react";
import { useSimulationStore } from "../../render/store/useSimulationStore";
import {
  CLOCK_SPEEDS,
  MINUTES_PER_DAY,
  formatClockTime,
  formatDay,
  type ClockSpeed,
} from "../../simulation/clock/clock-types";
import { hanDay } from "../labels/bianjing-labels";
import { SeasonIcon } from "../calendar/season-icons";
import { shichenForMinute } from "../time/shichen";
import { useUiShellStore } from "../shell/ui-shell-store";
import { TimeTravelPanel } from "../time/TimeTravelPanel";

/**
 * Today at a glance, as one paper card: head, readings, controls, footnote.
 * Every reading is carried by a .pp-* primitive; the four layers only group
 * them, so no value lives in a layer of its own.
 */
export interface SimulationClockPanelProps {
  onOpenTimeTravel?: () => void;
}

export function SimulationClockPanel({ onOpenTimeTravel }: SimulationClockPanelProps = {}) {
  const snapshot = useSimulationStore((s) => s.snapshot);
  const paused = useSimulationStore((s) => s.paused);
  const speed = useSimulationStore((s) => s.speed);
  const error = useSimulationStore((s) => s.error);
  const togglePause = useSimulationStore((s) => s.togglePause);
  const setSpeed = useSimulationStore((s) => s.setSpeed);
  const openSeasonPanel = useUiShellStore((s) => s.openSeasonPanel);
  const clockMode = useSimulationStore((s) => s.clock.mode);
  const live = clockMode === "realtime";
  const [travelOpen, setTravelOpen] = useState(false);
  const openTravel = (): void => {
    if (onOpenTimeTravel) {
      onOpenTimeTravel();
      return;
    }
    setTravelOpen(true);
  };

  if (error) {
    return (
      <div className="sim-clock-bar sim-clock-bar-error pp-panel" role="status">
        模拟未启动：{error}
      </div>
    );
  }

  const time = snapshot?.time;
  const calendar = snapshot?.calendar;
  const watch = time ? shichenForMinute(time.minuteOfDay) : null;
  const progress = time ? (time.minuteOfDay / MINUTES_PER_DAY) * 100 : 0;
  const percent = Math.round(progress);
  const weather = snapshot?.weather;
  const low = weather?.temperatureMin;
  const high = weather?.temperatureMax;
  const snow = weather?.snowCoverage ?? 0;
  const ice = weather?.iceCoverage ?? 0;
  const wet = weather?.surfaceWetness ?? 0;
  const runningFestival = calendar?.activeFestivals[0];
  const comingFestival = calendar?.nextFestival;
  const nightHint = (festival: typeof runningFestival): string =>
    festival && festival.windowCount > 1 ? `第 ${festival.windowIndex + 1}/${festival.windowCount} 夜` : "";
  const festivalHint = runningFestival
    ? `${runningFestival.name} ${nightHint(runningFestival) || "进行中"}`
    : comingFestival
      ? `${comingFestival.name}${nightHint(comingFestival) ? ` ${nightHint(comingFestival)}` : ""} 还有 ${Math.max(1, Math.ceil(comingFestival.minutesUntilStart / MINUTES_PER_DAY))} 天`
      : null;
  const runLabel = live ? "随今时" : paused ? "暂歇" : `${speed}× 行`;
  const barLabel = [
    time ? hanDay(calendar?.date.day ?? time.day) : "--",
    watch ? `${watch.primaryLabel} ${watch.quarterLabel}` : "--",
    runLabel,
    `今日 ${percent}%`,
  ].join(" · ");

  return (
    <>
      <section className="sim-clock-bar pp-panel" role="group" aria-label={barLabel}>
        <header className="sim-clock-head">
          <h2 className="sim-clock-head__title">时序</h2>
          <span className="pp-subtitle sim-clock-state">{runLabel}</span>
        </header>
        <dl className="pp-metrics sim-clock-metrics">
          <div>
            <dt>日</dt>
            <dd>
              <b className="sim-clock-day" title={time ? formatDay(calendar?.date.day ?? time.day) : ""}>
                {time ? hanDay(calendar?.date.day ?? time.day) : "--"}
              </b>
            </dd>
          </div>
          <div>
            <dt>时刻</dt>
            <dd>
              <b className="sim-clock-clock" title={time ? formatClockTime(time) : ""}>
                {watch ? watch.primaryLabel : "--"}
              </b>
              <span className="pp-unit sim-clock-quarter">{watch ? watch.quarterLabel : "--"}</span>
            </dd>
          </div>
          <div>
            <dt>季令</dt>
            <dd>
              {calendar ? (
                <button
                  type="button"
                  className="sim-clock-season"
                  title={`${calendar.date.year} 年 ${calendar.seasonLabel} · ${calendar.dateLabel}${calendar.termLabel ? " · " + calendar.termLabel : ""}${festivalHint ? " · " + festivalHint : ""} · 展开四时详情`}
                  onClick={openSeasonPanel}
                >
                  <SeasonIcon season={calendar.date.season} size={15} decorative />
                  <span>{calendar.seasonLabel} · {calendar.dateLabel}</span>
                </button>
              ) : (
                "--"
              )}
            </dd>
          </div>
          <div>
            <dt>天时</dt>
            <dd>
              {weather ? (
                <>
                <span
                  className="sim-clock-weather"
                  title={`${weather.label} · ${weather.temperature.toFixed(1)}°C · 风力 ${weather.windStrength.toFixed(1)}${weather.remainingMinutes === undefined ? "" : ` · 还剩 ${weather.remainingMinutes} 分钟`}`}
                >
                  {weather.label}
                  <b>{Math.round(weather.temperature)}°</b>
                </span>
                {low !== undefined && high !== undefined ? (
                  <span className="sim-clock-range" title="今日最低与最高气温">
                    低 {Math.round(low)}° · 高 {Math.round(high)}°
                  </span>
                ) : null}
                {snow > 0.02 || ice > 0.02 || wet > 0.2 ? (
                  <span
                    className="sim-clock-surface"
                    title="积雪覆盖率、河冰覆盖率与地面湿度"
                  >
                    {snow > 0.02 ? `积雪 ${Math.round(snow * 100)}%` : ""}
                    {ice > 0.02 ? ` 河冰 ${Math.round(ice * 100)}%` : ""}
                    {wet > 0.2 ? ` 地湿 ${Math.round(wet * 100)}%` : ""}
                  </span>
                ) : null}
                <span className="sim-clock-approx" title="太阳、月亮与月相按近似天文模型推算，非精确星历">日月位置为近似</span>
                </>
              ) : (
                "--"
              )}
            </dd>
          </div>
        </dl>
        <div className="pp-module sim-clock-controls">
          <div className="pp-module-head">
            <h3>行止</h3>
            <span className="sim-clock-progress-label">{percent}%</span>
          </div>
          <div className="sim-clock-actions">
            <button
              type="button"
              className={paused ? "sim-clock-pause paused" : "sim-clock-pause"}
              disabled={live}
              aria-disabled={live}
              title={live ? "随今时由电脑时钟驱动，暂停不可用" : undefined}
              onClick={togglePause}
            >
              {live ? "随今时" : paused ? "续行" : "暂歇"}
            </button>
            <div className="sim-clock-speeds">
              {CLOCK_SPEEDS.map((value: ClockSpeed) => (
                <button
                  key={value}
                  type="button"
                  className={speed === value && !live ? "active" : ""}
                  disabled={live}
                  aria-disabled={live}
                  title={live ? "随今时不受倍速影响" : undefined}
                  onClick={() => setSpeed(value)}
                >
                  {value}×
                </button>
              ))}
            </div>
            <button
              type="button"
              className={clockMode === "realtime" ? "sim-clock-travel is-realtime" : "sim-clock-travel"}
              title="行止、时区与日期 · 时序回溯"
              onClick={openTravel}
              aria-haspopup="dialog"
            >
              {clockMode === "realtime" ? "今时" : "改时"}
            </button>
          </div>
          <progress
            className="sim-clock-progress pp-bar"
            value={progress}
            max={100}
            title={"今日进度 " + percent + "%"}
          />
        </div>
        <p className="pp-footnote sim-clock-note">
          {live ? <span>实时模式 · 电脑时钟驱动，暂停与倍速不可用</span> : festivalHint ? (
            <b className="sim-clock-festival">{festivalHint}</b>
          ) : calendar ? (
            <span>无节庆在望</span>
          ) : null}
        </p>
      </section>
      {travelOpen ? <TimeTravelPanel onClose={() => setTravelOpen(false)} /> : null}
    </>
  );
}
