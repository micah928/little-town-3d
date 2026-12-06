import { useEffect, useMemo, useState } from "react";
import { useSimulationStore } from "../../render/store/useSimulationStore";
import { usePedestrianUiStore } from "../stores/pedestrian-ui-store";
import { UI_TERMS } from "../labels/bianjing-labels";

interface FrameReadout {
  fps: number;
  frameMsAvg: number;
  drawCalls: number;
  triangles: number;
  visible: number;
}

interface PerfWindow {
  __ltPerf?: { summary(): { fps: number; frameMsAvg: number; drawCalls: number; triangles: number } };
  __ltLod?: { counts: { l0: number; l1: number; l2: number; l3: number; hidden: number } };
}

const EMPTY: FrameReadout = { fps: 0, frameMsAvg: 0, drawCalls: 0, triangles: 0, visible: 0 };

/** Read the render-side probes without making them React state. */
function readFrame(): FrameReadout {
  const probe = (window as unknown as PerfWindow);
  const stats = probe.__ltPerf?.summary();
  const counts = probe.__ltLod?.counts;
  return {
    fps: stats?.fps ?? 0,
    frameMsAvg: stats?.frameMsAvg ?? 0,
    drawCalls: stats?.drawCalls ?? 0,
    triangles: stats?.triangles ?? 0,
    visible: counts ? counts.l0 + counts.l1 + counts.l2 + counts.l3 : 0,
  };
}

function useFrameReadout(): FrameReadout {
  const [readout, setReadout] = useState<FrameReadout>(EMPTY);
  useEffect(() => {
    const id = window.setInterval(() => setReadout(readFrame()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return readout;
}

const nf = (value: number) => value.toLocaleString("zh-CN");

function formatMinute(atMinute: number): string {
  const minute = Math.floor(((atMinute % 1440) + 1440) % 1440);
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

/**
 * The Stage 7 city console: the eleven crowd counters, who works where, where
 * people have gathered, and the frame budget they cost.
 *
 * Every number is read from the snapshot the simulation publishes or from the
 * render probes; nothing is estimated here.
 */
export function CityLifePanel() {
  const snapshot = useSimulationStore((state) => state.snapshot);
  const rows = useSimulationStore((state) => state.rows);
  const showHeatmap = usePedestrianUiStore((state) => state.showHeatmap);
  const toggleHeatmap = usePedestrianUiStore((state) => state.toggleHeatmap);
  const frame = useFrameReadout();

  const occupations = useMemo(() => {
    const tally = new Map<string, number>();
    for (const row of rows) tally.set(row.occupationName, (tally.get(row.occupationName) ?? 0) + 1);
    return [...tally.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "zh-Hans-CN"))
      .slice(0, 6);
  }, [rows]);

  if (!snapshot) {
    return (
      <div className="panel">
        <h2 className="panel-title">市井生活</h2>
        <p className="empty-hint">模拟准备中…</p>
      </div>
    );
  }

  const crowd = snapshot.crowd;
  const counts = snapshot.activityCounts;
  const atHome = crowd?.atHome ?? 0;
  const active = crowd ? Math.max(0, crowd.total - atHome) : 0;
  const gatherings = snapshot.gatherings ?? [];
  const lifeEvents = (snapshot.lifeEvents ?? [])
    .filter((event) => event.kind === "visit-enter" || event.kind === "visit-leave" || event.kind === "market-browse")
    .slice(0, 6);

  return (
    <div className="panel">
      <h2 className="panel-title">市井生活</h2>
      <div className="stat-grid">
        <div><b>{nf(crowd?.total ?? snapshot.population)}</b><span>{UI_TERMS.population}</span></div>
        <div><b>{nf(active)}</b><span>{UI_TERMS.present}</span></div>
        <div><b>{nf(frame.visible)}</b><span>入画渲染</span></div>
        <div><b>{nf(crowd?.moving ?? 0)}</b><span>行走中</span></div>
        <div><b>{nf(snapshot.workingResidents)}</b><span>在工作</span></div>
        <div><b>{nf(counts.shopping)}</b><span>{UI_TERMS.shopping}</span></div>
        <div><b>{nf(counts.studying)}</b><span>就学</span></div>
        <div><b>{nf(snapshot.restingResidents)}</b><span>休息</span></div>
        <div><b>{nf(counts.socializing)}</b><span>{UI_TERMS.social}</span></div>
        <div><b>{nf(crowd?.visiting ?? counts.visiting)}</b><span>到访</span></div>
        <div><b>{nf(crowd?.waiting ?? 0)}</b><span>等待</span></div>
      </div>
      <p className="panel-note">
        场所座位 {nf(crowd?.venueSeated ?? 0)} / {nf(crowd?.venueSeats ?? 0)} · 交谈 {nf(crowd?.conversations ?? 0)} 场（{nf(crowd?.conversationParticipants ?? 0)} 人）
        · 入画渲染为 L0–L3 档位合计（人物网格不做视锥剔除）
      </p>

      {occupations.length > 0 && (
        <>
          <h3 className="panel-subtitle">职业分布</h3>
          <ul className="mini-list">
            {occupations.map((row) => (
              <li key={row.name}><span>{row.name}</span><b>{nf(row.count)}</b></li>
            ))}
          </ul>
        </>
      )}

      {gatherings.length > 0 && (
        <>
          <h3 className="panel-subtitle">聚集点</h3>
          <ul className="mini-list">
            {gatherings.slice(0, 5).map((spot) => (
              <li key={spot.locationId}><span>{spot.label}</span><b>{nf(spot.count)}</b></li>
            ))}
          </ul>
        </>
      )}

      {lifeEvents.length > 0 && (
        <>
          <h3 className="panel-subtitle">市井动态</h3>
          <ul className="mini-list">
            {lifeEvents.map((event) => (
              <li key={event.id}>
                <div><span>{event.label}</span></div>
                <b>{formatMinute(event.atMinute)}</b>
              </li>
            ))}
          </ul>
        </>
      )}

      <h3 className="panel-subtitle">性能</h3>
      <div className="stat-grid">
        <div><b>{frame.fps.toFixed(1)}</b><span>FPS</span></div>
        <div><b>{frame.frameMsAvg.toFixed(2)}</b><span>帧时 ms</span></div>
        <div><b>{nf(frame.drawCalls)}</b><span>Draw Call</span></div>
        <div><b>{nf(Math.round(frame.triangles / 1000))}k</b><span>三角形</span></div>
      </div>
      <button type="button" className="layer-toggle" onClick={toggleHeatmap}>
        {showHeatmap ? "关闭人群热力图" : "开启人群热力图"}
      </button>
    </div>
  );
}
