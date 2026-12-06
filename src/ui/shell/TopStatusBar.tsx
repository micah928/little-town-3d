import { useSimulationStore } from "../../render/store/useSimulationStore";
import { useTownStore } from "../../render/store/useTownStore";
import { formatClockTime } from "../../simulation/clock/clock-types";
import { shichenForMinute } from "../time/shichen";
import { SeasonIcon } from "../calendar/season-icons";
import { CITY_BRAND, MODE_LABELS, hanDay, hanNumber } from "../labels/bianjing-labels";
import { useUiShellStore, type UiMode } from "./ui-shell-store";
import { useAudioStore } from "../../audio/audio-store";
import { NavIcon } from "./NavIcon";

const MODES: { id: UiMode; label: string; hint: string }[] = [
  { id: "immersive", label: MODE_LABELS.immersive, hint: "收起两侧面板，只看汴河两岸" },
  { id: "manage", label: MODE_LABELS.manage, hint: "户口、市廛、舟楫、岁时与统计" },
  { id: "design", label: MODE_LABELS.design, hint: "舆图图层、城郭边界与人流铺装" },
];

/** Top status bar: city title, live almanac readouts, mode switch and the left/top toggles. */
export function TopStatusBar() {
  const snapshot = useSimulationStore((s) => s.snapshot);
  const paused = useSimulationStore((s) => s.paused);
  const world = useTownStore((s) => s.world);
  const mode = useUiShellStore((s) => s.mode);
  const setMode = useUiShellStore((s) => s.setMode);
  const toggleLeft = useUiShellStore((s) => s.toggleLeft);
  const topOpen = useUiShellStore((s) => s.topOpen);
  const toggleTop = useUiShellStore((s) => s.toggleTop);
  const openSeasonPanel = useUiShellStore((s) => s.openSeasonPanel);
  const openSoundPanel = useAudioStore((s) => s.setPanelOpen);
  const audioMuted = useAudioStore((s) => s.settings.muted || s.settings.mode === "muted");

  const time = snapshot?.time;
  const calendar = snapshot?.calendar;
  const weather = snapshot?.weather;
  const liveEvents = snapshot?.events?.liveCount ?? 0;
  const running = snapshot?.events?.activeCount ?? 0;
  const watch = time ? shichenForMinute(time.minuteOfDay) : null;
  const season = calendar?.date.season ?? "spring";

  if (!topOpen) {
    return (
      <header className="app-top is-mini">
        <button
          type="button"
          className="top-mini-entry"
          title="展开城市状态"
          aria-label="展开城市状态"
          onClick={toggleTop}
        >
          <span className="brand-mark" aria-hidden="true">{CITY_BRAND.mark}</span>
          <b>{CITY_BRAND.name}</b>
          <span className="top-mini-readout" title={time ? formatClockTime(time) : ""}>
            {time && watch ? `${hanDay(calendar?.date.day ?? time.day)} · ${watch.primaryLabel} · ${watch.quarterLabel}` : "历象未定"}
          </span>
          <span className={paused ? "top-mini-status paused" : "top-mini-status"}>
            <i aria-hidden="true" />
            {paused ? "暂歇" : "运行"}
          </span>
          <span className="top-mini-caret" aria-hidden="true">﹀</span>
        </button>
      </header>
    );
  }

  return (
    <header className="app-top">
      <div className="top-brand" title={world.seed}>
        <span className="brand-mark" aria-hidden="true">
          {CITY_BRAND.mark}
        </span>
        <div className="brand-text">
          <b>{CITY_BRAND.name}</b>
          <em>{CITY_BRAND.subtitle}</em>
        </div>
      </div>

      <div className="top-readouts">
        <span className="top-chip" title={calendar?.dateLabel ?? ""}>
          <em>日</em>
          <b>{time ? hanNumber(calendar?.date.day ?? time.day) : "--"}</b>
        </span>
        <button
          type="button"
          className="top-chip top-season-chip"
          title={calendar ? `${calendar.seasonLabel} · ${calendar.termLabel} · 展开四时详情` : "展开四时详情"}
          onClick={openSeasonPanel}
        >
          <SeasonIcon season={season} size={16} decorative />
          <em>令</em>
          <b>{calendar ? `${calendar.seasonLabel} · ${calendar.termLabel}` : "--"}</b>
        </button>
        <span className="top-chip">
          <em>天</em>
          <b>{weather ? `${weather.label} ${Math.round(weather.temperature)}°` : "--"}</b>
        </span>
        <span className="top-chip">
          <em>户</em>
          <b>{snapshot ? `${hanNumber(snapshot.population)} 口` : "--"}</b>
        </span>
        <span className="top-chip">
          <em>事</em>
          <b>{liveEvents > 0 ? `${hanNumber(running)} 起 · ${hanNumber(liveEvents)} 在册` : "无"}</b>
        </span>
        <span className={paused ? "top-chip top-status paused" : "top-chip top-status"}>
          <i aria-hidden="true" />
          {paused ? "暂歇" : "运行"}
        </span>
      </div>

      <div className="top-actions">
        <button
          type="button"
          className={audioMuted ? "icon-button sound-button is-muted" : "icon-button sound-button"}
          title={audioMuted ? "声景已静音 · 打开设置" : "声景设置"}
          aria-label="声景设置"
          onClick={() => openSoundPanel(true)}
        >
          <span className="sound-glyph" aria-hidden="true">♪</span>
        </button>
        <div className="mode-switch" role="group" aria-label="游观模式">
          {MODES.map((entry) => (
            <button
              key={entry.id}
              type="button"
              title={entry.hint}
              className={mode === entry.id ? "active" : ""}
              onClick={() => setMode(entry.id)}
            >
              {entry.label}
            </button>
          ))}
        </div>
        <button type="button" className="icon-button" title="展开或收起左侧导航" onClick={toggleLeft}>
          <NavIcon name="menu" />
        </button>
        <button type="button" className="icon-button top-collapse" title="收起城市状态栏" onClick={toggleTop}>
          <span aria-hidden="true">︿</span>
        </button>
      </div>
    </header>
  );
}
