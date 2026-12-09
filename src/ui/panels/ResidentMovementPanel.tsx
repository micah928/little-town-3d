import { useMemo } from "react";
import { useSimulationStore } from "../../render/store/useSimulationStore";
import { formatClockTime, toSimulationTime } from "../../simulation/clock/clock-types";
import { cacheHitRate, emptyCacheStats } from "../../simulation/navigation/pathfinding-types";
import { emptyPedestrianSummary } from "../../simulation/pedestrians/pedestrian-types";
import { absoluteShichenLabel } from "../time/shichen";

function formatArrival(minute: number | undefined): string {
  if (minute === undefined || !Number.isFinite(minute)) return "—";
  return absoluteShichenLabel(minute);
}

/** Walker headcount, the path cache counters, and the selected resident's speed arithmetic. */
export function ResidentMovementPanel() {
  const snapshot = useSimulationStore((s) => s.snapshot);
  const selectedResidentId = useSimulationStore((s) => s.selectedResidentId);
  const totalResidents = snapshot?.population ?? 0;

  const data = useMemo(() => {
    const state = useSimulationStore.getState();
    const simulation = state.simulation;
    const engine = simulation?.engine;
    const pedestrians = simulation?.pedestrians;
    const residentId = state.selectedResidentId;
    return {
      summary: engine?.pedestrianSummary() ?? emptyPedestrianSummary(),
      stats: engine?.pathfindingStats() ?? emptyCacheStats(),
      motion: residentId ? pedestrians?.motionView(residentId) : undefined,
      arrival: residentId ? pedestrians?.navigationView(residentId)?.estimatedArrivalMinute : undefined,
      residentName: residentId ? engine?.residentSnapshot(residentId)?.name : undefined,
    };
  }, [snapshot, selectedResidentId]);

  const { summary, stats, motion, arrival, residentName } = data;
  const hitRate = cacheHitRate(stats) * 100;
  const layerMissing = totalResidents > 0 && summary.total === 0;

  return (
    <div className="panel pp-panel" data-pp-frame="record">
      <h2 className="panel-title">行旅脚程</h2>
      <p className="pp-subtitle">
        在册 {totalResidents} 人 · 行人层 {summary.total} 人 · 等待 {summary.waiting} · 站立{" "}
        {summary.standing}
      </p>
      <dl className="pp-metrics">
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <circle cx="9" cy="4.5" r="1.8" />
              <path d="M9 6.5v5l-3 4M9 11.5l3 4M6 9h6" />
            </svg>
            行人层
          </dt>
          <dd>
            <b>{summary.total}</b>
            <span className="pp-unit">人</span>
            <span className="pp-state">在册 {totalResidents} 人 · 已接入行人层</span>
          </dd>
        </div>
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M2.5 13.5h4l3-8 3 5h3" />
            </svg>
            行走中
          </dt>
          <dd>
            <b>{summary.moving}</b>
            <span className="pp-unit">人</span>
            <span className="pp-state">等待 {summary.waiting} · 站立 {summary.standing}</span>
          </dd>
        </div>
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <circle cx="9" cy="9" r="6" />
              <path d="M9 5.5v4M9 12.2v.6" />
            </svg>
            导航受阻
          </dt>
          <dd>
            <b>{summary.blocked}</b>
            <span className="pp-unit">人</span>
            <span className="pp-state">已到达 {summary.arrived} 人</span>
          </dd>
        </div>
      </dl>
      <section className="pp-module">
        <div className="pp-module-head">
          <h3>选中居民步速</h3>
          <span>{residentName ? residentName : "未选中"}</span>
        </div>
        {!selectedResidentId && (
          <p className="pp-empty">
            尚未选中居民。点选场景中的行人或居民名册中的一行，可查看原始步速、0.5 修正、拥挤与天气修正、实际步速和预计到达。
          </p>
        )}
        {selectedResidentId && !motion && (
          <p className="pp-empty">该居民没有接入行人层，暂时读不到步速与预计到达。</p>
        )}
        {selectedResidentId && motion && (
          <>
            <div className="pp-formula">
              <i>原始</i>
              <b>{motion.baseSpeed.toFixed(2)}</b>
              <span>m/s</span>
              <i>× 全局</i>
              <b>{motion.movementMultiplier.toFixed(2)}</b>
              <i>× 拥挤</i>
              <b>{motion.crowdFactor.toFixed(2)}</b>
              <i>× 天气</i>
              <b>{motion.weatherFactor.toFixed(2)}</b>
              <i>= 实际</i>
              <b>{motion.effectiveSpeed.toFixed(2)}</b>
              <span>m/s</span>
            </div>
            <div className="pp-rows">
              <div>
                <dt>预计到达</dt>
                <dd
                  title={
                    arrival !== undefined
                      ? `第 ${toSimulationTime(arrival).day} 日 ${formatClockTime(toSimulationTime(arrival))}`
                      : ""
                  }
                >
                  {formatArrival(arrival)}
                </dd>
              </div>
            </div>
            <p className="pp-footnote">
              {motion.walking
                ? "行走中：实际步速已含四档修正。"
                : "当前不在行走；修正系数是下一次起步的读数。"}
            </p>
          </>
        )}
      </section>
      <section className="pp-module">
        <div className="pp-module-head">
          <h3>路径缓存</h3>
          <span>命中率 {hitRate.toFixed(1)}%</span>
        </div>
        <div className="pp-rows">
          <div>
            <dt>命中率</dt>
            <dd>{hitRate.toFixed(1)}%</dd>
          </div>
          <div>
            <dt>平均寻路耗时</dt>
            <dd>{stats.averageComputeMs.toFixed(2)} ms</dd>
          </div>
          <div>
            <dt>请求 / 命中</dt>
            <dd>
              {stats.requests} / {stats.hits}
            </dd>
          </div>
        </div>
        {layerMissing && <p className="pp-footnote">行人层尚未接入，等待寻路系统挂载。</p>}
      </section>
    </div>
  );
}
