import { lazy, Suspense, useEffect, useRef } from "react";
import { TownCanvas } from "../render/TownCanvas";
import { useTownStore, type LayerKey } from "../render/store/useTownStore";
import { revealPlanLayers, restorePlanLayers } from "../render/store/plan-layer-preset";
import { useUiShellStore } from "../ui/shell/ui-shell-store";
import { TopStatusBar } from "../ui/shell/TopStatusBar";
import { NavRail } from "../ui/shell/NavRail";
import { InspectorHost } from "../ui/shell/InspectorHost";
import { TimelineConsole } from "../ui/shell/TimelineConsole";
import { ScrollBackdrop } from "../ui/shell/ScrollBackdrop";
import { SeasonInfoPanel } from "../ui/calendar/SeasonInfoPanel";
import { readCrowdBenchParams } from "../render/crowd-bench/crowd-bench-params";
import { BridgeheadStandPanel } from "../ui/bridgehead/BridgeheadStandPanel";
import { readBridgeheadTestParams } from "../render/bridgehead/bridgehead-params";
import { CanvasErrorBoundary } from "../boot/CanvasErrorBoundary";
import { bootMark, bootStage } from "../boot/boot-progress";
import { AudioSystem } from "../audio/AudioSystem";
import { installAudioLifecycleProbe, useAudioLifecycleMounted } from "../audio/audio-lifecycle-probe";
import { SoundPanel } from "../ui/shell/SoundPanel";
import { SoundChip } from "../ui/shell/SoundChip";
import { OpeningTour } from "../ui/tour/OpeningTour";

/** The crowd benchmark is a debug surface, so it travels outside the shell chunk. */
const CrowdBenchCanvas = lazy(() =>
  import("../render/crowd-bench/CrowdBenchCanvas").then((module) => ({
    default: module.CrowdBenchCanvas,
  })),
);

/**
 * Shell frame: top status bar, the nav rail, the city canvas and the bottom
 * timeline. The right side is not a column any more: a selected object gets a
 * floating card that follows it, and its detail page is an overlay. The canvas
 * is mounted once; every panel switch only rewrites root classes, so the
 * renderer never remounts.
 */
export function App() {
  const mode = useUiShellStore((s) => s.mode);
  const section = useUiShellStore((s) => s.section);
  const leftOpen = useUiShellStore((s) => s.leftOpen);
  const bottomOpen = useUiShellStore((s) => s.bottomOpen);
  const topOpen = useUiShellStore((s) => s.topOpen);
  const photoMode = useUiShellStore((s) => s.photoMode);
  const audioMounted = useAudioLifecycleMounted();
  const rootRef = useRef<HTMLDivElement>(null);
  const leftCloseTimer = useRef<number | null>(null);
  /** The layers 营城图志 forced on; leaving the view puts exactly those back. */
  const planLayers = useRef<LayerKey[]>([]);

  const cancelLeftClose = () => {
    if (leftCloseTimer.current !== null) {
      window.clearTimeout(leftCloseTimer.current);
      leftCloseTimer.current = null;
    }
  };
  const scheduleLeftClose = () => {
    cancelLeftClose();
    leftCloseTimer.current = window.setTimeout(() => {
      leftCloseTimer.current = null;
      useUiShellStore.getState().hideLeftOnHover();
    }, 420);
  };

  useEffect(() => installAudioLifecycleProbe(), []);

  // The narrow-screen inspector stops above the console, so its live height
  // becomes a CSS variable instead of a hard-coded guess.
  useEffect(() => {
    const root = rootRef.current;
    const bottom = root?.querySelector<HTMLElement>(".app-bottom");
    if (!root || !bottom) return;
    const apply = () => {
      root.style.setProperty("--bottom-h", Math.ceil(bottom.getBoundingClientRect().height) + "px");
    };
    apply();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(apply);
    observer?.observe(bottom);
    window.addEventListener("resize", apply);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", apply);
    };
  }, [bottomOpen, topOpen]);

  useEffect(() => () => cancelLeftClose(), []);

  // The shell is painted only after React commits; the Canvas reports its first
  // real frame separately, and the splash waits for both.
  useEffect(() => {
    bootStage(62, "铺陈界面", "正在展开岁时与市井");
    bootMark("ui");
    if (readCrowdBenchParams(window.location.search)) {
      bootStage(88, "初绘成景", "正在校验灯火与水色");
      bootMark("frame");
    }
  }, []);

  // 营造 reads the city as a drawing: entering puts the plan layers on, and
  // leaving puts back exactly the ones this view forced, so the grid does not
  // follow the reader into the other sections.
  useEffect(() => {
    if (mode === "design") {
      const preset = revealPlanLayers(useTownStore.getState().layers);
      planLayers.current = preset.forced;
      if (preset.forced.length > 0) useTownStore.setState({ layers: preset.layers });
      // The layer switches sit beside the plan, so 营造 lands on 营城图志.
      useUiShellStore.getState().setSection("analysis");
      return;
    }
    if (planLayers.current.length === 0) return;
    useTownStore.setState({ layers: restorePlanLayers(useTownStore.getState().layers, planLayers.current) });
    planLayers.current = [];
  }, [mode]);

  // ?scene=bridgehead-physics-test keeps the host canvas and shell frame, but
  // swaps the city for the stand and its own panel.
  if (readBridgeheadTestParams(window.location.search)) {
    return (
      <div className="app-root bridgehead-stand">
        <main className="app-center">
          <div className="app-canvas">
            <CanvasErrorBoundary>
              <TownCanvas />
            </CanvasErrorBoundary>
          </div>
        </main>
        <BridgeheadStandPanel />
      </div>
    );
  }

  // ?bench=crowd swaps the whole console for the crowd-rendering benchmark.
  const bench = readCrowdBenchParams(window.location.search);
  if (bench) {
    return (
      <Suspense fallback={null}>
        <CrowdBenchCanvas params={bench} />
      </Suspense>
    );
  }

  const rootClass = [
    "app-root",
    "mode-" + mode,
    leftOpen ? "left-open" : "left-closed",
    bottomOpen ? "bottom-open" : "bottom-closed",
    topOpen ? "top-open" : "top-closed",
    photoMode ? "photo-mode" : "",
  ].join(" ");

  return (
    <div
      ref={rootRef}
      className={rootClass}
      data-section={section}
      onPointerMove={(event) => {
        if (event.pointerType !== "mouse" || event.clientX > 12) return;
        cancelLeftClose();
        useUiShellStore.getState().revealLeftOnHover();
      }}
    >
      <ScrollBackdrop section={section} />
      {audioMounted ? <AudioSystem /> : null}
      <TopStatusBar />
      <OpeningTour />
      <SoundPanel />
      <SoundChip />
      <SeasonInfoPanel />
      <NavRail onPointerEnter={cancelLeftClose} onPointerLeave={scheduleLeftClose} />
      <main className="app-center">
        <div className="app-canvas">
          <CanvasErrorBoundary>
            <TownCanvas />
          </CanvasErrorBoundary>
        </div>
      </main>
      <InspectorHost />
      <TimelineConsole />
    </div>
  );
}
