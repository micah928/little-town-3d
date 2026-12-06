import { useState } from "react";
import { useSimulationStore } from "../../render/store/useSimulationStore";
import { formatMinuteOfDay } from "../../simulation/clock/clock-types";
import { MINUTES_PER_DAY } from "../../simulation/calendar/calendar-types";
import { WEATHER_LABELS, WEATHER_TYPES, type WeatherType } from "../../simulation/weather/weather-types";
import {
  EVENT_CATEGORY_LABELS,
  EVENT_STATUS_LABELS,
  countRows,
  countdownLabel,
  FESTIVAL_ACTIVITY_LABELS,
  eventProgress,
  eventWindowLabel,
  historyRows,
  shichenWindowLabel,
} from "./event-panel-model";
import { isDebugMode } from "./debug-mode";
import { upcomingFestivals } from "./calendar-panel-model";
import { festivalActivityFor, type FestivalActivityKind } from "../../simulation/events/festival-activity";
import { festivalMarketGoods } from "../../simulation/events/festival-presentation";
import { GOODS_BY_ID } from "../../data/economy/goods";
import { absoluteShichenLabel } from "../time/shichen";
import { UI_TERMS } from "../labels/bianjing-labels";

const nf = (value: number) => value.toLocaleString("zh-CN");

/** Peaks and live events deserve the accent border; the winding-down tail does not. */
const LIVE_RANK: Record<string, number> = { peak: 0, active: 1, "winding-down": 2 };

const RIVER_LEVEL_LABELS: Record<string, string> = {
  normal: "常行",
  reduced: "减班",
  "lantern-zone": "河灯区",
  "race-course": "赛段封航",
  ice: "冰封",
};

/**
 * What the city is putting on today: live windows with their capacity and
 * progress, the ecology readings that decide whether anything fires at all, the
 * history of what has closed, and — in dev builds — the controls to poke it.
 */
export function CityEventPanel() {
  const snapshot = useSimulationStore((state) => state.snapshot);
  const simulation = useSimulationStore((state) => state.simulation);
  const refresh = useSimulationStore((state) => state.refresh);
  const [definitionId, setDefinitionId] = useState("street-performance");
  const [selectedEventId, setSelectedEventId] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const events = simulation?.events;
  const engine = simulation?.engine;
  const debug = isDebugMode();

  if (!snapshot) {
    return (
      <div className="panel">
        <h2 className="panel-title">岁时活动</h2>
        <p className="empty-hint">模拟准备中…</p>
      </div>
    );
  }

  const eventSnapshot = snapshot.events;
  const live = eventSnapshot?.live ?? [];
  const rows = eventSnapshot ? countRows(eventSnapshot.counts) : [];
  const next = eventSnapshot?.next;
  const weather = snapshot.weather;
  const ecology = snapshot.ecology;
  const stalls = snapshot.stalls ?? [];
  const openStalls = stalls.filter((stall) => stall.isOpen).length;
  const trade = simulation?.stallTrade.summary();
  const alerts = simulation?.economy.stockAlerts();
  const boats = simulation?.transport.summary().boats;
  const riverPolicy = snapshot.riverPolicy;
  const busiest = (snapshot.gatherings ?? [])[0];
  const attending = live.reduce((sum, view) => sum + view.participants, 0);
  const crowd = simulation?.eventCrowd.stats();
  const festivalActivityRows = Object.entries(crowd?.byActivity ?? {})
    .filter(([, count]) => count > 0)
    .map(([kind, count]) => ({ label: FESTIVAL_ACTIVITY_LABELS[kind as FestivalActivityKind] ?? kind, count }));
  const history = historyRows(events?.historyEntries() ?? [], 5);
  const definitions = events?.registry.list() ?? [];
  const now = snapshot.time.totalMinutes;
  const selected = live.find((view) => view.id === selectedEventId) ?? live[0];

  const act = (label: string, run: () => boolean) => {
    const ok = run();
    setNotice(ok ? `${label} 已生效` : `${label} 未生效`);
    refresh();
  };

  const scheduleNow = () => {
    if (!events) return;
    const result = events.schedule(definitionId, Math.round(now) + 10);
    setNotice(
      "event" in result
        ? `已排期 ${result.event.name}（${absoluteShichenLabel(result.event.scheduledStart)}）`
        : `排期被拒：${result.rejected}`,
    );
    refresh();
  };

  const jumpToNextFestival = () => {
    const target = upcomingFestivals(now, 1)[0];
    if (!target) return;
    const params = new URLSearchParams(window.location.search);
    params.set("day", String(Math.floor(target.startMinute / MINUTES_PER_DAY) + 1));
    params.set("at", formatMinuteOfDay(target.startMinute));
    params.set("warmup", "0");
    params.set("pause", "1");
    window.location.search = params.toString();
  };

  const forceWeather = (value: string) => {
    engine?.forceWeather(value === "" ? null : (value as WeatherType));
    setNotice(value === "" ? "天气交回 seed" : `天气已钉在 ${WEATHER_LABELS[value as WeatherType]}`);
    refresh();
  };

  return (
    <div className="panel">
      <h2 className="panel-title">岁时活动</h2>
      <div className="stat-grid pair">
        {rows.map((row) => (
          <div key={row.key}><b>{nf(row.value)}</b><span>{row.label}</span></div>
        ))}
      </div>
      <p className="panel-note">
        共 {nf(eventSnapshot?.total ?? 0)} 场 · 存活 {nf(eventSnapshot?.liveCount ?? 0)} 场 · 历史 {nf(eventSnapshot?.historyCount ?? 0)} 条
        {next ? `　下一场 ${next.name} · ${countdownLabel(next.start - now)}` : ""}
      </p>

      {live.length === 0 ? (
        <p className="empty-hint">此刻街上没有事件；市集、演出与节庆按日历排期。</p>
      ) : (
        live
          .slice()
          .sort((left, right) => LIVE_RANK[left.status] - LIVE_RANK[right.status] || right.participants - left.participants)
          .slice(0, 4)
          .map((view) => {
            const activity = festivalActivityFor(view.definitionId);
            const featuredGoods = festivalMarketGoods(view.definitionId)
              .map((goodsId) => GOODS_BY_ID.get(goodsId)?.name)
              .filter((name): name is string => Boolean(name));
            return (
              <div className={"event-card" + (LIVE_RANK[view.status] <= 1 ? " is-live" : "")} key={view.id}>
                <div className="event-card-top">
                  <b>{view.name}</b>
                  <span>
                    {EVENT_CATEGORY_LABELS[view.category]} · {EVENT_STATUS_LABELS[view.status]}
                    {activity ? ` · ${activity.label}` : ""}
                  </span>
                </div>
                <p className="panel-note">
                  <span title={eventWindowLabel(view.start, view.end)}>{shichenWindowLabel(view.start, view.end)}</span> · {view.venueId} · {UI_TERMS.attendance}{" "}
                  {nf(view.participants)} / {UI_TERMS.venueCapacity} {nf(view.capacity)}
                </p>
                {featuredGoods.length > 0 ? <p className="panel-note">市货 {featuredGoods.join(" · ")}</p> : null}
                <div
                  className="event-bar"
                  role="progressbar"
                  aria-label={UI_TERMS.eventProgress}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(eventProgress(view, now) * 100)}
                >
                  <i style={{ width: `${Math.round(eventProgress(view, now) * 100)}%` }} />
                </div>
              </div>
            );
          })
      )}

      <h3 className="panel-subtitle">城市生态</h3>
      {festivalActivityRows.length > 0 ? (
        <p className="panel-note">
          节庆累计 {festivalActivityRows.map((row) => row.label + " " + nf(row.count)).join(" · ")}
          {crowd && crowd.hosts > 0 ? "　主家 " + nf(crowd.hosts) + " 户 · 走访 " + nf(crowd.visits) + " 人" : ""}
        </p>
      ) : null}
      <div className="stat-grid">
        <div><b>{weather?.label ?? "—"}</b><span>{weather ? `${Math.round(weather.temperature)}°C` : "天气"}</span></div>
        <div><b>{nf(attending)}</b><span>{UI_TERMS.attendance}</span></div>
        <div><b>{nf(openStalls)}</b><span>开放摊位</span></div>
        <div><b>{nf(trade?.sales ?? 0)}</b><span>摊位成交</span></div>
        <div><b>{nf(alerts?.outOfStock ?? 0)}</b><span>断货商户</span></div>
        <div><b>{nf(boats?.sailing ?? 0)}</b><span>在航船</span></div>
      </div>
      {riverPolicy ? (
        <p className="panel-note">
          河运 {RIVER_LEVEL_LABELS[riverPolicy.level] ?? riverPolicy.level} · 班次 {Math.round(riverPolicy.serviceFactor * 100)}% · {riverPolicy.reason}
        </p>
      ) : null}
      <p className="panel-note">
        最挤 {busiest ? `${busiest.label} ${nf(busiest.count)} 人` : "—"} · 摊位营收 {nf(trade?.revenue ?? 0)} 文
        · 生态触发 {nf(ecology?.counters.crowdSignals ?? 0)} 拥挤 / {nf(ecology?.counters.shortageSignals ?? 0)} 短缺
        （今日 {nf(ecology?.counters.firedToday ?? 0)} 场，被拒 {nf(ecology?.counters.refused ?? 0)}）
      </p>

      {history.length > 0 && (
        <>
          <h3 className="panel-subtitle">{UI_TERMS.eventHistory}</h3>
          <ul className="mini-list">
            {history.map((entry) => (
              <li key={`${entry.id}-${entry.window}`}>
                <span>{entry.name} · <i className="history-window" title={entry.windowTitle}>{entry.window}</i></span>
                <b>{entry.statusLabel} · {nf(entry.participants)} 人</b>
              </li>
            ))}
          </ul>
        </>
      )}

      {debug && (
        <>
          <h3 className="panel-subtitle">调试</h3>
          <div className="debug-controls">
            <select value={definitionId} onChange={(event) => setDefinitionId(event.target.value)}>
              {definitions.map((definition) => (
                <option key={definition.id} value={definition.id}>{definition.name}</option>
              ))}
            </select>
            <button type="button" className="layer-toggle" onClick={scheduleNow}>十分钟后开始</button>
          </div>
          <div className="debug-controls">
            <select
              value={selected?.id ?? ""}
              onChange={(event) => setSelectedEventId(event.target.value)}
              disabled={live.length === 0}
            >
              {live.length === 0 ? <option value="">当前无事件</option> : null}
              {live.map((view) => (
                <option key={view.id} value={view.id}>{view.name}</option>
              ))}
            </select>
            <button type="button" className="layer-toggle" disabled={!selected || !events} onClick={() => selected && act("暂停", () => events!.pause(selected.id))}>暂停</button>
            <button type="button" className="layer-toggle" disabled={!selected || !events} onClick={() => selected && act("恢复", () => events!.resume(selected.id))}>恢复</button>
            <button type="button" className="layer-toggle" disabled={!selected || !events} onClick={() => selected && act("提前结束", () => events!.endEarly(selected.id, Math.round(now)))}>提前结束</button>
            <button type="button" className="layer-toggle" disabled={!selected || !events} onClick={() => selected && act("取消", () => events!.cancel(selected.id))}>取消</button>
          </div>
          <div className="debug-controls">
            <select value={engine?.weather.forcedType ?? ""} onChange={(event) => forceWeather(event.target.value)}>
              <option value="">按 seed 自然变化</option>
              {WEATHER_TYPES.map((type) => (
                <option key={type} value={type}>钉住 {WEATHER_LABELS[type]}</option>
              ))}
            </select>
            <button type="button" className="layer-toggle" onClick={jumpToNextFestival}>跳到下一节庆</button>
          </div>
          {notice && <p className="panel-note">{notice}</p>}
        </>
      )}
    </div>
  );
}
