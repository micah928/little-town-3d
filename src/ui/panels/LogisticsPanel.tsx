import { formatClockTime, toSimulationTime } from "../../simulation/clock/clock-types";
import type { LogisticsStats, TransportTask } from "../../simulation/logistics/logistics-types";
import { useSimulationStore } from "../../render/store/useSimulationStore";
import { formatNumber, useTransportPoll } from "./TransportPanel";
import { UI_TERMS } from "../labels/bianjing-labels";
import { absoluteShichenLabel } from "../time/shichen";

interface LogisticsView {
  stats: LogisticsStats;
  recent: TransportTask[];
}

const MODE_LABELS: Record<TransportTask["transportMode"], string> = {
  cart: "车运",
  porter: "人挑",
  ship: "船运",
  combined: "联运",
};

const STATUS_LABELS: Record<TransportTask["status"], string> = {
  created: "已创建",
  queued: "排队",
  assigned: "已派",
  loading: "装货",
  in_transit: "在途",
  unloading: "卸货",
  delivered: "完成",
  failed: "失败",
  cancelled: "取消",
};

const STATUS_TONES: Record<TransportTask["status"], string> = {
  created: "pending",
  queued: "pending",
  assigned: "pending",
  loading: "pending",
  in_transit: "moving",
  unloading: "pending",
  delivered: "arrived",
  failed: "blocked",
  cancelled: "idle",
};

function taskMinute(task: TransportTask): number {
  return task.finishedAt ?? task.startedAt ?? task.createdAt;
}

/** Cargo and task counters, plus the six most recently moved tasks. */
export function LogisticsPanel() {
  const view = useTransportPoll<LogisticsView | null>(() => {
    const sim = useSimulationStore.getState().simulation;
    if (!sim) return null;
    const recent = sim.transport.logistics
      .taskList()
      .filter(
        (task) =>
          task.status === "delivered" ||
          task.status === "in_transit" ||
          task.status === "unloading" ||
          task.status === "loading",
      )
      .sort((a, b) => taskMinute(b) - taskMinute(a))
      .slice(0, 6);
    return { stats: sim.engine.logisticsStats(), recent };
  });

  if (!view) {
    return (
      <div className="panel pp-panel" data-pp-frame="record">
        <h2 className="panel-title">货运簿</h2>
        <p className="pp-empty">模拟准备中…</p>
      </div>
    );
  }

  const stats = view.stats;

  return (
    <div className="panel pp-panel" data-pp-frame="record">
      <h2 className="panel-title">货运簿</h2>
      <p className="pp-subtitle">
        货物 {stats.cargoTotal} · 送达 {stats.cargoDelivered} · 转运 {stats.transferredUnits} 件
      </p>
      <dl className="pp-metrics">
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M2.5 13.5h13M5 13.5V8M9 13.5V6M13 13.5V9.5" />
            </svg>
            在途
          </dt>
          <dd>
            <b>{stats.cargoInTransit}</b>
            <span className="pp-unit">件</span>
            <span className="pp-state">仓储 {stats.cargoStored} 件</span>
          </dd>
        </div>
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <rect x="3.5" y="4.5" width="11" height="9" />
              <path d="M3.5 8h11" />
            </svg>
            仓储
          </dt>
          <dd>
            <b>{stats.cargoStored}</b>
            <span className="pp-unit">件</span>
            <span className="pp-state">存量 {stats.cargoTotal} 件</span>
          </dd>
        </div>
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <circle cx="9" cy="9" r="6" />
              <path d="M9 5.5v4M9 12.2v.6" />
            </svg>
            失败
          </dt>
          <dd>
            <b>{stats.tasksFailed}</b>
            <span className="pp-unit">单</span>
            <span className="pp-state">
              {stats.tasksFailed > 0 ? "需查排队与受阻" : "无失败单"}
            </span>
          </dd>
        </div>
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <circle cx="9" cy="9" r="6" />
              <path d="M9 5.5V9l2.6 1.8" />
            </svg>
            均时
          </dt>
          <dd>
            <b>{formatNumber(stats.averageDeliveryMinutes, 1)}</b>
            <span className="pp-unit">分</span>
            <span className="pp-state">送达单平均耗时</span>
          </dd>
        </div>
      </dl>
      <section className="pp-module">
        <div className="pp-module-head">
          <h3>货物</h3>
          <span>{stats.cargoTotal} 件</span>
        </div>
        <div className="pp-rows">
          <div><dt>货物</dt><dd>{stats.cargoTotal}</dd></div>
          <div><dt>仓储</dt><dd>{stats.cargoStored}</dd></div>
          <div><dt>在途</dt><dd>{stats.cargoInTransit}</dd></div>
          <div><dt>送达</dt><dd>{stats.cargoDelivered}</dd></div>
          <div><dt>转运件</dt><dd>{stats.transferredUnits}</dd></div>
          <div><dt>均时</dt><dd>{formatNumber(stats.averageDeliveryMinutes, 1)} 分</dd></div>
        </div>
      </section>
      <section className="pp-module">
        <div className="pp-module-head">
          <h3>{UI_TERMS.logisticsTask}</h3>
          <span>{stats.tasksTotal} 单 · 进行 {stats.tasksActive}</span>
        </div>
        <div className="pp-rows">
          <div><dt>{UI_TERMS.logisticsTask}</dt><dd>{stats.tasksTotal}</dd></div>
          <div><dt>排队</dt><dd>{stats.tasksQueued}</dd></div>
          <div><dt>进行</dt><dd>{stats.tasksActive}</dd></div>
          <div><dt>完成</dt><dd>{stats.tasksDelivered}</dd></div>
          <div><dt>失败</dt><dd>{stats.tasksFailed}</dd></div>
          <div><dt>船 / 陆</dt><dd>{stats.shipTasks} / {stats.cartTasks}</dd></div>
        </div>
      </section>
      <section className="pp-module">
        <div className="pp-module-head">
          <h3>最近调度</h3>
          <span>{view.recent.length} / 6 单</span>
        </div>
        {view.recent.length > 0 ? (
          <div className="pp-ledger">
            {view.recent.map((task) => (
              <div key={task.id} className="pp-ledger-row">
                <div className="pp-ledger-name">
                  {MODE_LABELS[task.transportMode]} · {task.cargoId}
                </div>
                <div className="pp-ledger-meta">
                  <span title={formatClockTime(toSimulationTime(taskMinute(task)))}>
                    {absoluteShichenLabel(taskMinute(task))}
                  </span>
                  <span className="pp-badge" data-tone={STATUS_TONES[task.status]}>
                    {STATUS_LABELS[task.status]}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="pp-empty">还没有可展示的{UI_TERMS.logisticsTask}。</p>
        )}
        <ul className="pp-missing">
          <li>
            MISSING_LOGISTICS_DATA：统计层只有货物总数与转运件数，没有按货物的在途/缺口清单，故缺口只报失败单数与失败率。
          </li>
        </ul>
      </section>
    </div>
  );
}
