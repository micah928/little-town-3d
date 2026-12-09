import { useSimulationStore } from "../../render/store/useSimulationStore";
import type { ActivityType } from "../../simulation/schedules/activity-types";
import { UI_TERMS } from "../labels/bianjing-labels";

/** Activities that happen away from home, used for the "外出活动" row. */
const AWAY_ACTIVITIES: ActivityType[] = [
  "eating",
  "shopping",
  "socializing",
  "visiting",
  "entertainment",
  "praying",
];

function share(part: number, total: number): string {
  if (total <= 0) return "0%";
  return Math.round((part / total) * 100) + "%";
}

export function PopulationPanel() {
  const snapshot = useSimulationStore((s) => s.snapshot);
  const error = useSimulationStore((s) => s.error);

  if (error) {
    return (
      <div className="panel pp-panel" data-pp-frame="record">
        <h2 className="panel-title">户口簿</h2>
        <p className="pp-subtitle">模拟未启动</p>
        <p className="pp-empty">模拟未启动：{error}</p>
      </div>
    );
  }
  if (!snapshot) {
    return (
      <div className="panel pp-panel" data-pp-frame="record">
        <h2 className="panel-title">户口簿</h2>
        <p className="pp-subtitle">读取中</p>
        <p className="pp-empty">模拟准备中…</p>
      </div>
    );
  }

  const away = AWAY_ACTIVITIES.reduce((sum, key) => sum + snapshot.activityCounts[key], 0);
  const population = snapshot.population;
  const average = snapshot.households > 0 ? (population / snapshot.households).toFixed(1) : "0.0";
  const still = snapshot.restingResidents;
  const rows = [
    { label: "在工作", count: snapshot.workingResidents },
    { label: "在休息", count: still },
    { label: "外出活动", count: away },
    { label: "待出行", count: snapshot.pendingTravelResidents },
  ];

  return (
    <div className="panel pp-panel" data-pp-frame="record">
      <h2 className="panel-title">户口簿</h2>
      <p className="pp-subtitle">
        共 {population} 人 · {snapshot.households} 户 · 户均 {average} 人
      </p>
      <dl className="pp-metrics">
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <circle cx="9" cy="5.5" r="2.6" />
              <path d="M3.6 15c0-2.6 2.4-4.4 5.4-4.4s5.4 1.8 5.4 4.4" />
            </svg>
            {UI_TERMS.population}
          </dt>
          <dd>
            <b>{population}</b>
            <span className="pp-unit">人</span>
            <span className="pp-state">
              就业 {snapshot.employed} 人 · 占 {share(snapshot.employed, population)}
            </span>
          </dd>
        </div>
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M2.5 8L9 3l6.5 5" />
              <path d="M4.5 8v7h9V8" />
            </svg>
            家庭数
          </dt>
          <dd>
            <b>{snapshot.households}</b>
            <span className="pp-unit">户</span>
            <span className="pp-state">户均 {average} 人 / 户</span>
          </dd>
        </div>
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M2.5 15V6.5l4-2 4 2 5-2V15" />
              <path d="M6.5 15v-4h4v4" />
            </svg>
            在工作
          </dt>
          <dd>
            <b>{snapshot.workingResidents}</b>
            <span className="pp-unit">人</span>
            <span className="pp-state">占 {share(snapshot.workingResidents, population)}</span>
          </dd>
        </div>
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M2.5 13.5h13" />
              <path d="M4.5 13.5V8M9 13.5V5.5M13.5 13.5V10" />
            </svg>
            外出活动
          </dt>
          <dd>
            <b>{away}</b>
            <span className="pp-unit">人</span>
            <span className="pp-state">占 {share(away, population)}</span>
          </dd>
        </div>
      </dl>
      <section className="pp-module">
        <div className="pp-module-head">
          <h3>行止分布</h3>
          <span>{population} 人 · 待出行 {snapshot.pendingTravelResidents} 人</span>
        </div>
        <div className="pp-list">
          {rows.map((row) => (
            <div key={row.label} className="pp-line">
              <span className="pp-line-label">{row.label}</span>
              <progress className="pp-bar" value={row.count} max={Math.max(1, population)} />
              <span className="pp-line-value">
                {row.count} · {share(row.count, population)}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
