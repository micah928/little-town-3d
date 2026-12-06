import { useSimulationStore } from "../../render/store/useSimulationStore";
import { daysUntilNextTerm } from "../almanac/AlmanacBoard";
import { daysLeftInSeason } from "../../simulation/calendar/calendar";
import { SolarTermWheel } from "../calendar/SolarTermWheel";
import { SeasonIcon } from "../calendar/season-icons";
import { useUiShellStore } from "../shell/ui-shell-store";
import { absoluteShichenLabel } from "../time/shichen";
import { countdownLabel } from "./event-panel-model";
import { festivalNowRows, upcomingFestivals } from "./calendar-panel-model";

/**
 * The city calendar: what day it is, which season and solar term the day sits in,
 * what is running now and what the next observances are.
 *
 * Every field comes from the snapshot the simulation publishes; the upcoming
 * list is computed from the same festival catalogue the scheduler books from.
 */
export function CityCalendarPanel() {
  const snapshot = useSimulationStore((state) => state.snapshot);
  /** Real progress inside the running term; the wheel gets its day count from here. */
  const almanac = useSimulationStore((state) => state.snapshot?.almanac);
  const openSeasonPanel = useUiShellStore((state) => state.openSeasonPanel);
  const calendar = snapshot?.calendar;

  if (!snapshot || !calendar) {
    return (
      <div className="panel">
        <h2 className="panel-title">岁时日历</h2>
        <p className="empty-hint">模拟准备中…</p>
      </div>
    );
  }

  const date = calendar.date;
  const now = snapshot.time.totalMinutes;
  const next = calendar.nextFestival;
  const upcoming = upcomingFestivals(now, 3);
  const current = festivalNowRows({
    states: snapshot.festivalPresentation ?? [],
    nowMinute: now,
    river: snapshot.riverPolicy,
    moon: snapshot.almanac?.moon,
    dayIndex: date.dayIndex,
    next: next ? { id: next.id, name: next.name, windowStartMinute: next.windowStartMinute } : undefined,
  });

  return (
    <div className="panel">
      <h2 className="panel-title">岁时日历</h2>
      <div className="stat-grid pair">
        <div><b>{date.year} 年</b><span>纪年</span></div>
        <div><b>{calendar.dateLabel}</b><span>{date.lunar.available ? "农历" : "月日"}</span></div>
        <div><b className="season-inline"><SeasonIcon season={date.season} size={16} decorative />{calendar.seasonLabel}</b><span>季节</span></div>
        <div><b>{calendar.termLabel ?? "—"}</b><span>节令</span></div>
      </div>
      {current.length > 0 && (
        <>
          <h3 className="panel-subtitle">当前节庆</h3>
          <ul className="mini-list">
            {current.map((festival) => (
              <li key={festival.id}>
                <div>
                  <span>{festival.name}</span>
                  <em>
                    {festival.windowLabel}
                    {festival.windowCount > 1 ? ` · 第 ${festival.windowIndex + 1}/${festival.windowCount} 夜` : ""}
                    {` · ${festival.activityLabel}`}
                  </em>
                  <em>{festival.detail}</em>
                </div>
                <b>{festival.stage}</b>
              </li>
            ))}
          </ul>
        </>
      )}

      <SolarTermWheel
        currentTerm={date.term}
        season={date.season}
        daysIntoTerm={almanac?.daysIntoTerm}
        daysToNextTerm={almanac ? daysUntilNextTerm(almanac) : undefined}
        size={300}
        onSeasonClick={openSeasonPanel}
      />
      <p className="panel-note">
        公历 {date.gregorian.month} 月 {date.gregorian.day} 日 · {calendar.seasonLabel} · 第 {date.seasonDay} 日 · 还剩 {daysLeftInSeason(date)} 天
        {next ? `　下一节庆 ${next.name} · ${countdownLabel(next.minutesUntilStart)}` : "　今年已无节庆"}
      </p>

      <h3 className="panel-subtitle">接下来</h3>
      <ul className="mini-list">
        {upcoming.map((festival) => (
          <li key={`${festival.id}-${festival.startMinute}`}>
            <div>
              <span>{festival.name}</span>
              <em title={festival.name}>
                {festival.windowCount > 1 ? `第 ${festival.windowIndex + 1}/${festival.windowCount} 夜 · ` : ""}
                {absoluteShichenLabel(festival.startMinute)}
              </em>
            </div>
            <b>{countdownLabel(festival.minutesUntilStart)}</b>
          </li>
        ))}
      </ul>
      <p className="panel-note">
        岁时按真实公历、农历与二十四节气推算；元宵等连续多夜活动逐夜开闭，端午竞渡按真实河段状态封航。
      </p>
    </div>
  );
}
