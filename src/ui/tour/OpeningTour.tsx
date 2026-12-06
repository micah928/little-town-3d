import { useCallback, useEffect, useRef, useState } from "react";
import { useSimulationStore } from "../../render/store/useSimulationStore";
import { useTownStore } from "../../render/store/useTownStore";
import { useUiShellStore } from "../shell/ui-shell-store";
import {
  OPENING_TOUR_EVENT,
  OPENING_TOUR_STOPS,
  markOpeningTourSeen,
  openingTourStop,
  openingTourSummary,
  shouldAutoOpenOpeningTour,
} from "./opening-tour-model";
import "./opening-tour.css";

type TourStage = "intro" | number;

/**
 * The opening tour is a thin layer over the existing camera presets: it never
 * owns a second camera and never changes the simulation. The first visit gets
 * the intro card once; the nav rail can replay it later.
 */
export function OpeningTour() {
  const calendar = useSimulationStore((state) => state.snapshot?.calendar);
  const setCameraPreset = useTownStore((state) => state.setCameraPreset);
  const returnToWelcome = useTownStore((state) => state.returnToWelcome);
  const photoMode = useUiShellStore((state) => state.photoMode);
  const togglePhotoMode = useUiShellStore((state) => state.togglePhotoMode);
  const [visible, setVisible] = useState(false);
  const [stage, setStage] = useState<TourStage>("intro");
  const autoArmed = useRef(false);
  const calendarReady = Boolean(calendar);
  const summary = openingTourSummary(calendar);

  const endTour = useCallback(
    (goOverview: boolean) => {
      setVisible(false);
      setStage("intro");
      if (goOverview) returnToWelcome();
      markOpeningTourSeen();
    },
    [returnToWelcome],
  );

  // The splash outlives the first commit; arm once the real calendar is here.
  useEffect(() => {
    if (autoArmed.current || !calendarReady) return;
    autoArmed.current = true;
    if (!shouldAutoOpenOpeningTour(window.location.search)) return;
    const timer = window.setTimeout(() => setVisible(true), 850);
    return () => window.clearTimeout(timer);
  }, [calendarReady]);

  // A nav click replays the intro without touching the seen flag until it ends.
  useEffect(() => {
    const replay = () => {
      setStage("intro");
      setVisible(true);
    };
    window.addEventListener(OPENING_TOUR_EVENT, replay);
    return () => window.removeEventListener(OPENING_TOUR_EVENT, replay);
  }, []);

  // Entering observation mode folds the tour; its timers must not keep running.
  useEffect(() => {
    if (!photoMode || !visible) return;
    setVisible(false);
    setStage("intro");
  }, [photoMode, visible]);

  const begin = () => {
    const first = openingTourStop(0);
    if (!first) return;
    setCameraPreset(first.preset);
    setStage(0);
  };

  const advance = () => {
    if (stage === "intro") return;
    const next = openingTourStop(stage + 1);
    if (next) setStage(stage + 1);
    else endTour(true);
  };

  // One stop at a time: the camera tune and the dwell timer share this effect.
  useEffect(() => {
    if (!visible || stage === "intro") return;
    const stop = openingTourStop(stage);
    if (!stop) {
      endTour(true);
      return;
    }
    setCameraPreset(stop.preset);
    const timer = window.setTimeout(() => {
      const next = openingTourStop(stage + 1);
      if (next) setStage(stage + 1);
      else endTour(true);
    }, stop.holdMs);
    return () => window.clearTimeout(timer);
  }, [visible, stage, setCameraPreset, endTour]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest("input, textarea, select, [contenteditable=true]")) return;
      if (event.key === "Escape" && visible) {
        event.preventDefault();
        endTour(true);
        return;
      }
      if (event.key.toLowerCase() === "p" && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        togglePhotoMode();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible, endTour, togglePhotoMode]);

  useEffect(() => {
    const debug = {
      visible,
      stage,
      stop: typeof stage === "number" ? openingTourStop(stage)?.id ?? null : null,
      photoMode,
      stops: OPENING_TOUR_STOPS.map((stop) => stop.id),
    };
    (window as unknown as { __ltOpeningTourDebug?: typeof debug }).__ltOpeningTourDebug = debug;
  }, [visible, stage, photoMode]);

  const index = typeof stage === "number" ? stage : -1;
  const stop = index >= 0 ? openingTourStop(index) : null;

  return (
    <>
      {visible && (
        <div className={stage === "intro" ? "opening-tour is-intro" : "opening-tour is-stop"}>
          {stage === "intro" ? (
            <section className="opening-tour-card opening-tour-intro" role="dialog" aria-label="入城导览">
              <p className="opening-tour-kicker">入城 · 汴京图志</p>
              <h2>一卷汴河，千年入梦</h2>
              <p className="opening-tour-date">{summary.dateLine}</p>
              <p className="opening-tour-festival">{summary.festivalLine}</p>
              <p className="opening-tour-lede">
                随镜头看三处地标：虹桥、汴河与佛塔。也可直接入城，城中一切照常。
              </p>
              <div className="opening-tour-actions">
                <button type="button" className="opening-tour-primary" onClick={begin}>开始导览</button>
                <button type="button" onClick={() => endTour(true)}>自由游览</button>
              </div>
              <p className="opening-tour-hint">约 22 秒 · 可随时跳过 · 观景模式按 P</p>
            </section>
          ) : (
            <section className="opening-tour-card opening-tour-step" role="dialog" aria-label="地标导览" aria-live="polite">
              <div className="opening-tour-progress">
                <span>导览 · {index + 1} / {OPENING_TOUR_STOPS.length}</span>
                <div className="opening-tour-dots" aria-hidden="true">
                  {OPENING_TOUR_STOPS.map((item, dot) => (
                    <i key={item.id} className={dot <= index ? "is-on" : ""} />
                  ))}
                </div>
              </div>
              {stop && (
                <>
                  <p className="opening-tour-kicker">{stop.eyebrow}</p>
                  <h2>{stop.title}</h2>
                  <p className="opening-tour-detail">{stop.detail}</p>
                </>
              )}
              <div className="opening-tour-actions">
                <button type="button" className="opening-tour-primary" onClick={advance}>
                  {index + 1 >= OPENING_TOUR_STOPS.length ? "回到全城" : "下一景"}
                </button>
                <button type="button" onClick={() => endTour(true)}>跳过导览</button>
              </div>
            </section>
          )}
        </div>
      )}
      {photoMode && (
        <div className="photo-mode-dock">
          <span>观景模式 · 城郭自在</span>
          <button type="button" onClick={togglePhotoMode}>退出观景 · P</button>
        </div>
      )}
    </>
  );
}