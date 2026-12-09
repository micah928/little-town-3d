import { useSimulationStore } from "../../render/store/useSimulationStore";
import {
  ACTIVITY_LABELS,
  type ActivityType,
} from "../../simulation/schedules/activity-types";
import { ALL_FILTER, useResidentUiStore } from "../stores/resident-ui-store";

/** One tint per activity, shared with the resident timeline. */
export const ACTIVITY_TINT: Record<ActivityType, string> = {
  sleeping: "#3b4a6b",
  waking: "#6b8cae",
  eating: "#c98b4b",
  working: "#4a9fd4",
  shopping: "#c46f9c",
  socializing: "#8f7ad1",
  resting: "#5f9e8f",
  visiting: "#7aa6c2",
  transporting_goods: "#a97c50",
  selling: "#d4a24a",
  crafting: "#b07a4a",
  family_time: "#7fa06a",
  entertainment: "#d1685f",
  praying: "#9c8fb0",
  studying: "#c9b45c",
  idle: "#6b7a86",
};

const ACTIVITY_ORDER = Object.keys(ACTIVITY_LABELS) as ActivityType[];

/** Activities that happen inside the household; every other row is spent out in the city. */
const HOME_ACTIVITIES: ReadonlySet<ActivityType> = new Set<ActivityType>([
  "sleeping",
  "waking",
  "resting",
  "family_time",
  "idle",
]);

function share(part: number, total: number): string {
  if (total <= 0) return "0%";
  return Math.round((part / total) * 100) + "%";
}

interface ActivityRow {
  activity: ActivityType;
  label: string;
  count: number;
}

/** Where the population is right now, split into out-of-house and at-home boards. */
export function ActivitySummaryPanel() {
  const counts = useSimulationStore((s) => s.snapshot?.activityCounts);
  const activityFilter = useResidentUiStore((s) => s.activityFilter);
  const setActivityFilter = useResidentUiStore((s) => s.setActivityFilter);

  if (!counts) {
    return (
      <div className="panel pp-panel" data-pp-frame="record">
        <h2 className="panel-title">行迹分布</h2>
        <p className="pp-empty">模拟准备中…</p>
      </div>
    );
  }

  const rows: ActivityRow[] = ACTIVITY_ORDER
    .map((activity) => ({ activity, label: ACTIVITY_LABELS[activity], count: counts[activity] }))
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count);
  const max = rows.length > 0 ? rows[0].count : 1;
  const registered = rows.reduce((sum, row) => sum + row.count, 0);
  const away = rows.filter((row) => !HOME_ACTIVITIES.has(row.activity));
  const home = rows.filter((row) => HOME_ACTIVITIES.has(row.activity));
  const awayCount = away.reduce((sum, row) => sum + row.count, 0);
  const homeCount = home.reduce((sum, row) => sum + row.count, 0);

  const renderRow = (row: ActivityRow) => (
    <button
      key={row.activity}
      type="button"
      className="pp-line"
      aria-pressed={activityFilter === row.activity}
      onClick={() =>
        setActivityFilter(activityFilter === row.activity ? ALL_FILTER : row.activity)
      }
      title={"筛选：" + row.label}
    >
      <span className="pp-line-label">{row.label}</span>
      <progress className="pp-bar" value={row.count} max={max} />
      <span className="pp-line-value">
        {row.count} · {share(row.count, registered)}
      </span>
    </button>
  );

  return (
    <div className="panel pp-panel" data-pp-frame="record">
      <h2 className="panel-title">行迹分布</h2>
      <p className="pp-subtitle">
        在册 {registered} 人 · 在外 {awayCount} 人 · 居家 {homeCount} 人 · 点行可筛居民名录
      </p>
      <dl className="pp-metrics">
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <circle cx="6.5" cy="5" r="1.9" />
              <circle cx="11.8" cy="6.2" r="1.6" />
              <path d="M2.8 14c0-2.2 1.7-3.6 3.7-3.6s3.7 1.4 3.7 3.6" />
              <path d="M11 10.6c2 .2 3.4 1.5 3.4 3.4" />
            </svg>
            在册
          </dt>
          <dd>
            <b>{registered}</b>
            <span className="pp-unit">人</span>
            <span className="pp-state">在外 {share(awayCount, registered)} · 居家{" "}
              {share(homeCount, registered)}</span>
          </dd>
        </div>
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M3 5h12M3 9h12M3 13h7" />
            </svg>
            行迹种类
          </dt>
          <dd>
            <b>{rows.length}</b>
            <span className="pp-unit">种</span>
            <span className="pp-state">此刻有人在做的活动</span>
          </dd>
        </div>
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M4 14V9M9 14V5M14 14v-3" />
            </svg>
            最多一迹
          </dt>
          <dd>
            <b>{rows.length > 0 ? rows[0].count : 0}</b>
            <span className="pp-unit">人</span>
            <span className="pp-state">{rows.length > 0 ? rows[0].label : "暂无行迹"}</span>
          </dd>
        </div>
      </dl>
      {activityFilter !== ALL_FILTER && (
        <div className="pp-controls">
          <button type="button" className="pp-btn" onClick={() => setActivityFilter(ALL_FILTER)}>
            清除筛选（{ACTIVITY_LABELS[activityFilter as ActivityType] ?? activityFilter}）
          </button>
        </div>
      )}
      <section className="pp-module">
        <div className="pp-module-head">
          <h3>在外</h3>
          <span>{away.length} 类 · {awayCount} 人</span>
        </div>
        <div className="pp-list">{away.map(renderRow)}</div>
        {away.length === 0 && <p className="pp-empty">此刻无人外出。</p>}
      </section>
      <section className="pp-module">
        <div className="pp-module-head">
          <h3>居家</h3>
          <span>{home.length} 类 · {homeCount} 人</span>
        </div>
        <div className="pp-list">{home.map(renderRow)}</div>
        {home.length === 0 && <p className="pp-empty">此刻无人在家。</p>}
      </section>
    </div>
  );
}
