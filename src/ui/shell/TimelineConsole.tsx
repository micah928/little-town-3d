/**
 * 底部时间条：一条悬浮的纤细横带，控制条收在抽屉里。
 *
 * 第一行 = 十二时辰读数（主体）+ 干支刻 + 精确时刻 + 日出日落 + 天气；
 * 第二行 = 十二时辰轴（同时是拖动面，昼夜轻色 + 独立日出日落标记）；
 * 第三行 = 公历 / 农历 / 节气 / 季节 / 行止。
 * 抽屉里原封不动保留时钟控制条（行止 / 时区 / 跳日 / 倍速 / 暂歇）、
 * 节气轮、24 h 岁时活动轨与重新生成入口 —— 只改呈现，不删功能。
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactElement } from "react";
import type { AlmanacSettings, GregorianDate, SolarTermMoment } from "../../simulation/almanac/almanac-types";
import { solarTermsOfYear } from "../../simulation/almanac/solar-terms";
import type { SolarTerm } from "../../simulation/calendar/calendar-types";
import { MINUTES_PER_DAY } from "../../simulation/clock/clock-types";
import { solarState } from "../../render/environment/sky/solar";
import { dayOfYear } from "../../render/environment/sky/sky-direction";
import { useSimulationStore } from "../../render/store/useSimulationStore";
import { daysUntilNextTerm, formatGregorian, formatLunar } from "../almanac/AlmanacBoard";
import { AlmanacWeatherChip } from "../almanac/AlmanacWeatherChip";
import { termNote } from "../almanac/term-notes";
import { SEASON_META } from "../calendar/season-icons";
import { SolarTermGlyph, seasonOfTerm, termOrdinal } from "../calendar/solar-term-visuals";
import { SolarTermWheel } from "../calendar/SolarTermWheel";
import { SimulationClockPanel } from "../panels/SimulationClockPanel";
import { TimeTravelPanel } from "../time/TimeTravelPanel";
import { RegenerateBar } from "../RegenerateBar";
import { ShichenGlyph } from "../time/ShichenBadge";
import { ShichenStrip } from "../time/ShichenStrip";
import { formatMinuteOfDay, momentLabelOf, shichenForMinute } from "../time/shichen";
import "./../time/clock-board.css";
import { useUiShellStore } from "./ui-shell-store";

/** 农历历表起点：1900 年以前由定朔天文回推，误差约 ±1 日，必须明示。 */
const LUNAR_TABLE_FIRST_YEAR = 1900;
/** 「前往此日」与 TimeTravelPanel 的可回溯范围一致。 */
const LAST_TRAVEL_YEAR = 2100;

function dayKey(date: GregorianDate): number {
  return date.year * 10000 + date.month * 100 + date.day;
}

export function TimelineConsole(): ReactElement {
  const snapshot = useSimulationStore((s) => s.snapshot);
  const travelTo = useSimulationStore((s) => s.travelTo);
  const clock = useSimulationStore((s) => s.clock);
  const bottomOpen = useUiShellStore((s) => s.bottomOpen);
  const toggleBottom = useUiShellStore((s) => s.toggleBottom);
  const openSeasonPanel = useUiShellStore((s) => s.openSeasonPanel);

  const almanac = snapshot?.almanac;
  const liveMode = clock?.mode === "realtime";
  const weather = snapshot?.weather;
  const live = snapshot?.events?.live ?? [];
  const nowMinute = snapshot?.time ? snapshot.time.minuteOfDay : 0;

  // 拖动中的预览只活在这一层：轴上按 rAF 写 DOM，这里只收节流后的读数。
  const [previewMinute, setPreviewMinute] = useState<number | null>(null);
  const [pickedTerm, setPickedTerm] = useState<SolarTerm | null>(null);
  const [travelOpen, setTravelOpen] = useState(false);
  const [wallClock, setWallClock] = useState("");
  const shownMinute = previewMinute ?? nowMinute;
  const shichen = shichenForMinute(shownMinute);
  const shownTerm: SolarTerm | null = almanac ? (pickedTerm ?? almanac.term) : null;
  const nightFactor = solarState(shownMinute, almanac ? dayOfYear(almanac.date) : 1).nightFactor;

  // 极透玻璃在夜色里会失去纸面底色，界面文字必须随时辰一起转成浅色；
  // 只切颜色与局部纸面，不改背板 alpha / blur，玻璃 token 仍是唯一来源。
  useEffect(() => {
    document.documentElement.dataset.ltNight = nightFactor > 0.72 ? "1" : "0";
  }, [nightFactor]);

  // 实时模式把电脑时钟读数放在同一条状态栏里，便于核对“系统时间 / 应用时间”。
  useEffect(() => {
    if (!liveMode) {
      setWallClock("");
      return;
    }
    const tick = (): void => {
      const now = new Date();
      const pad = (value: number): string => String(value).padStart(2, "0");
      setWallClock(`${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [liveMode]);

  // 看板不算时钟：改时刻交给 shell，且只在历书已报出的那一天里移动。
  const seekMinute = useCallback(
    (minuteOfDay: number): void => {
      if (!almanac || liveMode) return;
      travelTo(almanac.date, minuteOfDay);
    },
    [almanac, liveMode, travelTo],
  );

  const jumpTarget = useMemo<SolarTermMoment | null>(() => {
    if (!almanac || !shownTerm || !clock) return null;
    const settings: AlmanacSettings = clock.almanac;
    const here = dayKey(almanac.date);
    const moments = [
      ...solarTermsOfYear(almanac.date.year, settings),
      ...solarTermsOfYear(almanac.date.year + 1, settings),
    ];
    const hits = moments.filter((moment) => moment.term === shownTerm);
    const next = hits.find((moment) => dayKey(moment.date) >= here) ?? hits[hits.length - 1];
    if (!next || next.date.year > LAST_TRAVEL_YEAR) return null;
    return next;
  }, [almanac, clock, shownTerm]);

  const jumpToTerm = useCallback((): void => {
    if (!jumpTarget) return;
    travelTo(jumpTarget.date, jumpTarget.startMinute);
  }, [jumpTarget, travelTo]);

  const openTermInDrawer = useCallback(
    (term: SolarTerm): void => {
      setPickedTerm(term);
      if (!bottomOpen) toggleBottom();
    },
    [bottomOpen, toggleBottom],
  );

  const segments = live.slice(0, 6).map((event) => {
    const start = ((event.start % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
    const span = Math.max(10, Math.min(event.end - event.start, MINUTES_PER_DAY));
    const left = (start / MINUTES_PER_DAY) * 100;
    const width = Math.min(100 - left, (span / MINUTES_PER_DAY) * 100);
    const tone = event.status === "active" || event.status === "peak" ? "running" : "planned";
    return { id: event.id, name: event.name, left, width: Math.max(1.2, width), tone };
  });

  // 不可靠的历法必须自己说出来：农历越界原文照显，天文回推加注误差。
  const lunarUnavailable = almanac ? !almanac.lunar.available : false;
  const lunarCaveat =
    almanac && almanac.lunar.available && almanac.date.year < LUNAR_TABLE_FIRST_YEAR
      ? "农历天文回推 · ±1 日"
      : null;

  return (
    <footer className={`app-bottom cb-board ${bottomOpen ? "is-open" : "is-folded"}`}>
      <div className="cb-band">
        <div className="cb-row cb-row--watch">
          <span className="cb-watch">
            <ShichenGlyph id={shichen.definition.glyph} size={20} />
            <span className="cb-watch__now">{shichen.primaryLabel}</span>
            <span className="cb-watch__quarter">{shichen.quarterLabel}</span>
          </span>
          <span className="cb-watch__clock" title="精确时刻">
            {formatMinuteOfDay(shownMinute)}
          </span>
          {previewMinute === null ? null : <span className="cb-watch__preview">拖动中</span>}
          {almanac ? (
            <>
              <span className="cb-sep" aria-hidden="true">
                ·
              </span>
              <span className="cb-sun" title="日出（历书）">
                <i className="cb-sun__mark" aria-hidden="true" />
                日出 {momentLabelOf(almanac.sun.sunrise)}
              </span>
              <span className="cb-sun cb-sun--set" title="日落（历书）">
                <i className="cb-sun__mark" aria-hidden="true" />
                日落 {momentLabelOf(almanac.sun.sunset)}
              </span>
            </>
          ) : null}
          <AlmanacWeatherChip
            condition={weather?.type ?? "clear"}
            label={weather?.label ?? ""}
            temperatureC={weather?.temperature ?? 0}
          />
          {weather && weather.temperatureMin !== undefined && weather.temperatureMax !== undefined ? (
            <span
              className="cb-climate"
              title={`今日低 ${Math.round(weather.temperatureMin)}° / 高 ${Math.round(weather.temperatureMax)}° · 地温 ${weather.groundTemperature ?? 0}° · 水温 ${weather.waterTemperature ?? 0}° · 积雪 ${weather.snowDepth ?? 0} cm · 河冰 ${Math.round((weather.iceCoverage ?? 0) * 100)}%（岸 ${Math.round((weather.iceShoreCoverage ?? weather.iceCoverage ?? 0) * 100)}% / 心 ${Math.round((weather.iceCenterCoverage ?? weather.iceCoverage ?? 0) * 100)}%） · 地湿 ${Math.round((weather.surfaceWetness ?? 0) * 100)}%`}
            >
              低 {Math.round(weather.temperatureMin)}° 高 {Math.round(weather.temperatureMax)}°
              {(weather.snowDepth ?? 0) > 0.1 ? ` · 雪 ${weather.snowDepth} cm` : ""}
              {(weather.iceCoverage ?? 0) > 0.02 ? ` · 冰 ${Math.round((weather.iceCoverage ?? 0) * 100)}%` : ""}
            </span>
          ) : null}
          <button
            type="button"
            className="cb-fold"
            onClick={toggleBottom}
            aria-expanded={bottomOpen}
            aria-controls="cb-drawer"
          >
            岁时活动
            <span className="cb-fold__arrow">{bottomOpen ? "收" : "展"}</span>
          </button>
        </div>

        <ShichenStrip
          minuteOfDay={shownMinute}
          sunriseMinute={almanac?.sun.sunrise}
          sunsetMinute={almanac?.sun.sunset}
          onSeek={seekMinute}
          onPreview={setPreviewMinute}
          disabled={liveMode}
        />

        <div className="cb-row cb-row--calendar">
          {almanac ? (
            <>
              <span className="cb-date">{formatGregorian(almanac)}</span>
              <span className="cb-sep" aria-hidden="true">
                ·
              </span>
              <span className={lunarUnavailable ? "cb-lunar is-unavailable" : "cb-lunar"}>
                {formatLunar(almanac.lunar)}
              </span>
              {lunarCaveat ? (
                <span
                  className="cb-caveat"
                  title="1101–1899 年的农历由定朔与中气天文回推，未加 ΔT，误差约 ±1 日"
                >
                  {lunarCaveat}
                </span>
              ) : null}
              <span className="cb-sep" aria-hidden="true">
                ·
              </span>
              <button
                type="button"
                className="cb-term"
                onClick={() => openTermInDrawer(almanac.term)}
                title={termNote(almanac.term)}
                aria-expanded={bottomOpen}
              >
                <SolarTermGlyph term={almanac.term} size={16} />
                <span>{almanac.term}</span>
              </button>
              <span className="cb-season">
                {SEASON_META[almanac.season].label}季 · 第 {almanac.seasonDay} 日
              </span>
            </>
          ) : null}
          <button
            type="button"
            className={liveMode ? "cb-mode is-realtime" : "cb-mode"}
            title={liveMode ? "随今时而行：时刻由电脑时钟驱动；点击调整时间" : "时序回溯：点击选择日期与时刻"}
            onClick={() => setTravelOpen(true)}
            aria-haspopup="dialog"
          >
            {liveMode ? (
              <>
                随今时 · 电脑时钟
                {wallClock ? <span className="cb-mode__wall">{wallClock}</span> : null}
              </>
            ) : (
              "时序回溯"
            )}
          </button>
        </div>
      </div>

      {bottomOpen ? (
        <section className="cb-drawer" id="cb-drawer" aria-label="时间与岁时控制">
          {almanac && shownTerm ? (
            <div className="cb-drawer__wheel">
              <SolarTermWheel
                currentTerm={almanac.term}
                season={almanac.season}
                daysIntoTerm={almanac.daysIntoTerm}
                daysToNextTerm={daysUntilNextTerm(almanac)}
                size={300}
                selectedTerm={shownTerm}
                onTermSelect={setPickedTerm}
                onSeasonClick={openSeasonPanel}
              />
            </div>
          ) : null}
          <div className="cb-drawer__main">
            <SimulationClockPanel onOpenTimeTravel={() => setTravelOpen(true)} />
            <div className="timeline-events">
              <span className="timeline-label">岁时活动</span>
              <div className="timeline-track">
                {segments.length === 0 ? <span className="timeline-empty">今无排期</span> : null}
                {segments.map((segment) => (
                  <span
                    key={segment.id}
                    className={`timeline-node ${segment.tone}`}
                    style={{ left: segment.left + "%", width: segment.width + "%" }}
                    title={segment.name}
                  >
                    {segment.name}
                  </span>
                ))}
                <i className="timeline-now" style={{ left: (nowMinute / MINUTES_PER_DAY) * 100 + "%" }} />
              </div>
              <span className="timeline-now-label" title={shichen.title}>
                {shichen.primaryLabel}
              </span>
              <RegenerateBar />
            </div>
            {shownTerm ? (
              <div className="cb-drawer__term">
                <span className="cb-drawer__term-name">{shownTerm}</span>
                <span className="cb-drawer__term-meta">
                  {SEASON_META[seasonOfTerm(shownTerm)].label}季 · 第 {termOrdinal(shownTerm)} / 24
                </span>
                <p className="cb-drawer__term-note">{termNote(shownTerm)}</p>
                {jumpTarget ? (
                  <span className="cb-drawer__jump-target">
                    → {jumpTarget.date.year}年{jumpTarget.date.month}月{jumpTarget.date.day}日{" "}
                    {formatMinuteOfDay(jumpTarget.startMinute)}
                  </span>
                ) : (
                  <span className="cb-drawer__jump-target">超出可回溯范围</span>
                )}
                <button
                  type="button"
                  className="cb-drawer__jump"
                  onClick={jumpToTerm}
                  disabled={jumpTarget === null}
                >
                  前往交节
                </button>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}
      {travelOpen ? <TimeTravelPanel onClose={() => setTravelOpen(false)} /> : null}
    </footer>
  );
}
