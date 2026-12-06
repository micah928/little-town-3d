/**
 * The season card opened from the top bar, the term wheel and the weather desk.
 * It reads only the published snapshot: season, term, weather, festivals and the
 * live city events, so the card can never drift away from the calendar.
 */
import { useEffect } from "react";
import type { ReactElement } from "react";
import { SEASON_LABELS } from "../../simulation/calendar/calendar-types";
import { useSimulationStore } from "../../render/store/useSimulationStore";
import { useUiShellStore } from "../shell/ui-shell-store";
import { SEASON_TERM_GROUPS } from "./solar-term-visuals";
import { SEASON_META, SeasonIcon } from "./season-icons";

export function SeasonInfoPanel(): ReactElement | null {
  const open = useUiShellStore((s) => s.seasonPanelOpen);
  const close = useUiShellStore((s) => s.closeSeasonPanel);
  const snapshot = useSimulationStore((s) => s.snapshot);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  if (!open) return null;

  const calendar = snapshot?.calendar;
  const season = calendar?.date.season ?? "spring";
  const meta = SEASON_META[season];
  const terms = SEASON_TERM_GROUPS[season];
  const activeFestivals = calendar?.activeFestivals ?? [];
  const liveEvents = snapshot?.events?.live ?? [];
  const activityNames = Array.from(
    new Set([
      ...activeFestivals.map((festival) => festival.name),
      ...liveEvents.map((event) => event.name),
      ...meta.activities,
    ]),
  ).slice(0, 6);
  const weather = snapshot?.weather;

  return (
    <div className="season-overlay" role="presentation" onClick={close}>
      <section
        className={`season-panel season-panel--${season}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="season-panel-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="season-panel__head">
          <div className="season-panel__mark">
            <SeasonIcon season={season} size={42} />
          </div>
          <div className="season-panel__title">
            <span className="season-panel__eyebrow">四时 · 岁时</span>
            <h2 id="season-panel-title">{meta.title}</h2>
            <p>{meta.description}</p>
          </div>
          <button type="button" className="season-panel__close" onClick={close} aria-label="收起四时详情">
            收
          </button>
        </header>

        <div className="season-panel__facts">
          <div><em>今季</em><b>{SEASON_LABELS[season]}</b></div>
          <div><em>节气</em><b>{calendar?.termLabel ?? "—"}</b></div>
          <div><em>季内</em><b>{calendar ? `第 ${calendar.date.seasonDay} 日` : "—"}</b></div>
          <div><em>天候</em><b>{weather ? `${weather.label} ${Math.round(weather.temperature)}°` : "—"}</b></div>
        </div>

        <div className="season-panel__section">
          <h3>本季六节气</h3>
          <ol className="season-panel__terms">
            {terms.map((term) => (
              <li key={term} className={calendar?.termLabel === term ? "is-current" : ""}>
                <span>{term}</span>
                <small>{calendar?.termLabel === term ? "今日" : "候"}</small>
              </li>
            ))}
          </ol>
        </div>

        <div className="season-panel__section">
          <h3>城中活动</h3>
          <ul className="season-panel__activities">
            {activityNames.map((name) => <li key={name}>{name}</li>)}
          </ul>
          {activityNames.length === 0 && <p className="season-panel__empty">今无集会，街市如常。</p>}
          {calendar?.nextFestival && (
            <p className="season-panel__next">
              下一节庆 · {calendar.nextFestival.name}
            </p>
          )}
        </div>

        <footer className="season-panel__foot">
          <span>岁时与月相取自当前历象</span>
          <button type="button" onClick={close}>合卷</button>
        </footer>
      </section>
    </div>
  );
}
