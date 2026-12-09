import { useMemo } from "react";
import { useSimulationStore } from "../../render/store/useSimulationStore";
import { formatClockTime, toSimulationTime } from "../../simulation/clock/clock-types";
import { locationLabel } from "../../simulation/locations";
import type { NavigationState } from "../../simulation/navigation/pathfinding-types";
import { UI_TERMS } from "../labels/bianjing-labels";
import { absoluteShichenLabel } from "../time/shichen";

const NAVIGATION_STATE_LABELS: Record<NavigationState, string> = {
  idle: "空闲",
  requested: "已请求路线",
  planning: "规划中",
  moving: "行走中",
  arrived: "已到达",
  blocked: "导航受阻",
  cancelled: "已取消",
};

const NAVIGATION_STATE_TONES: Record<NavigationState, string> = {
  idle: "idle",
  requested: "pending",
  planning: "pending",
  moving: "moving",
  arrived: "arrived",
  blocked: "blocked",
  cancelled: "idle",
};

/** Meters read as "12.4 m"; anything past 100 m drops the decimal. */
function formatMeters(value: number): string {
  if (!Number.isFinite(value)) return "—";
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)} m`;
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "—";
  const total = Math.round(seconds);
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return minutes > 0 ? `${minutes} 分 ${rest} 秒` : `${rest} 秒`;
}

function progressPercent(progress: number): number {
  if (!Number.isFinite(progress)) return 0;
  return Math.round(Math.min(1, Math.max(0, progress)) * 100);
}

/**
 * Trip readout for the selected resident. Every value is read from
 * engine.navigationView() or engine.residentSnapshot(); nothing is estimated.
 */
export function NavigationInfoPanel() {
  const selectedId = useSimulationStore((s) => s.selectedResidentId);
  const snapshot = useSimulationStore((s) => s.snapshot);

  // Runner snapshots carry no selection, so the trip is fetched from the engine
  // on every publish instead of being read off the snapshot.
  const data = useMemo(() => {
    if (!selectedId) return null;
    const engine = useSimulationStore.getState().simulation?.engine;
    if (!engine) return null;
    return {
      locations: engine.context.locations,
      resident: engine.residentSnapshot(selectedId),
      view: engine.navigationView(selectedId),
    };
  }, [selectedId, snapshot]);

  if (!selectedId) {
    return (
      <div className="panel pp-panel" data-pp-frame="record">
        <h2 className="panel-title">行旅指引</h2>
        <p className="pp-subtitle">未选中居民</p>
        <p className="pp-empty">选择一位居民查看出行信息</p>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="panel pp-panel" data-pp-frame="record">
        <h2 className="panel-title">行旅指引</h2>
        <p className="pp-subtitle">{selectedId}</p>
        <p className="pp-empty">模拟准备中…</p>
      </div>
    );
  }

  const { locations, resident, view } = data;
  const navigationState = view?.runtime.navigationState;
  const onTrip =
    navigationState !== undefined && navigationState !== "idle" && navigationState !== "cancelled";

  if (!view || !onTrip) {
    return (
      <div className="panel pp-panel" data-pp-frame="record">
        <h2 className="panel-title">行旅指引</h2>
        <p className="pp-subtitle">
          {resident?.name ?? selectedId} · {resident?.occupationName ?? "—"}
        </p>
        <div className="pp-rows">
          <div>
            <dt>居民</dt>
            <dd>{resident?.name ?? selectedId}</dd>
          </div>
        </div>
        <p className="pp-empty">当前无需出行</p>
      </div>
    );
  }

  const { path, runtime } = view;
  const percent = progressPercent(view.progress);
  return (
    <div className="panel pp-panel" data-pp-frame="record">
      <h2 className="panel-title">行旅指引</h2>
      <p className="pp-subtitle">
        {resident?.name ?? path.residentId} · {resident?.occupationName ?? "—"} ·{" "}
        {resident?.currentActivityLabel ?? "—"}
      </p>
      <dl className="pp-metrics">
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M3 13.5c2-4 4.5-4 6-1s4 3 6-.5" />
              <circle cx="3" cy="13.5" r="1.1" />
              <circle cx="15" cy="12" r="1.1" />
            </svg>
            路线长度
          </dt>
          <dd>
            <b>{formatMeters(path.totalDistance)}</b>
            <span className="pp-state">预计 {formatDuration(path.estimatedTravelSeconds)}</span>
          </dd>
        </div>
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M2.5 13.5h4l3-8 3 5h3" />
            </svg>
            已行走
          </dt>
          <dd>
            <b>{formatMeters(runtime.travelledDistance)}</b>
            <span className="pp-state">剩余 {formatMeters(view.remainingDistance)}</span>
          </dd>
        </div>
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <circle cx="9" cy="9" r="6" />
              <path d="M9 5.5V9l2.6 1.8" />
            </svg>
            剩余路程
          </dt>
          <dd>
            <b>{formatMeters(view.remainingDistance)}</b>
            <span className="pp-state">
              {typeof view.estimatedArrivalMinute === "number"
                ? `预计到达 ${absoluteShichenLabel(view.estimatedArrivalMinute)} · ${formatClockTime(
                    toSimulationTime(view.estimatedArrivalMinute)
                  )}`
                : "预计到达 —"}
            </span>
          </dd>
        </div>
      </dl>
      <section className="pp-module">
        <div className="pp-module-head">
          <h3>行程</h3>
          <span>进度 {percent}%</span>
        </div>
        <progress className="pp-bar" value={percent} max={100} data-tone="accent" />
        <div className="pp-rows">
          <div>
            <dt>出发地</dt>
            <dd>{locationLabel(locations, path.startLocationId)}</dd>
          </div>
          <div>
            <dt>目的地</dt>
            <dd>{locationLabel(locations, path.targetLocationId)}</dd>
          </div>
          <div>
            <dt>路线长度</dt>
            <dd>{formatMeters(path.totalDistance)}</dd>
          </div>
          <div>
            <dt>预计时间</dt>
            <dd>{formatDuration(path.estimatedTravelSeconds)}</dd>
          </div>
          <div>
            <dt>已行走距离</dt>
            <dd>{formatMeters(runtime.travelledDistance)}</dd>
          </div>
          {typeof view.estimatedArrivalMinute === "number" && (
            <div>
              <dt>预计到达</dt>
              <dd title={formatClockTime(toSimulationTime(view.estimatedArrivalMinute))}>
                {absoluteShichenLabel(view.estimatedArrivalMinute)}
              </dd>
            </div>
          )}
          {runtime.blockedReason && (
            <div>
              <dt>受阻原因</dt>
              <dd>{runtime.blockedReason}</dd>
            </div>
          )}
          <div>
            <dt>导航状态</dt>
            <dd>
              <span className="pp-badge" data-tone={NAVIGATION_STATE_TONES[navigationState]}>
                {NAVIGATION_STATE_LABELS[navigationState]}
              </span>
            </dd>
          </div>
        </div>
        <p className="pp-footnote">
          进度 {percent}% · 剩余 {formatMeters(view.remainingDistance)} · 行止口径为{UI_TERMS.activity}
        </p>
      </section>
    </div>
  );
}
