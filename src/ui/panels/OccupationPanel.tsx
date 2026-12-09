import { useMemo } from "react";
import { useSimulationStore } from "../../render/store/useSimulationStore";
import { ALL_FILTER, useResidentUiStore } from "../stores/resident-ui-store";

function share(part: number, total: number): string {
  if (total <= 0) return "0%";
  return Math.round((part / total) * 100) + "%";
}

/** Occupation distribution; a row also drives the resident list filter. */
export function OccupationPanel() {
  const rows = useSimulationStore((s) => s.rows);
  const employed = useSimulationStore((s) => s.snapshot?.employed);
  const occupationFilter = useResidentUiStore((s) => s.occupationFilter);
  const setOccupationFilter = useResidentUiStore((s) => s.setOccupationFilter);

  const stats = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of rows) counts.set(row.occupationName, (counts.get(row.occupationName) ?? 0) + 1);
    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "zh-Hans-CN"));
  }, [rows]);

  const total = rows.length;
  const employedCount = employed ?? 0;
  const idle = Math.max(0, total - employedCount);
  const max = stats.length > 0 ? stats[0].count : 1;

  return (
    <div className="panel pp-panel" data-pp-frame="record">
      <h2 className="panel-title">百业分布</h2>
      <p className="pp-subtitle">
        在册 {total} 人 · {stats.length} 种职业 · 就业 {employedCount} / {total} 人
      </p>
      <dl className="pp-metrics">
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M3 15V8M9 15V4M15 15v-5" />
            </svg>
            就业人口
          </dt>
          <dd>
            <b>{employedCount}</b>
            <span className="pp-unit">人</span>
            <span className="pp-state">
              就业 {employedCount} / {total} 人 · 占 {share(employedCount, total)}
            </span>
          </dd>
        </div>
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <circle cx="9" cy="9" r="5.5" />
              <path d="M5 13L13 5" />
            </svg>
            未就业
          </dt>
          <dd>
            <b>{idle}</b>
            <span className="pp-unit">人</span>
            <span className="pp-state">占 {share(idle, total)} · 含孩童与闲居</span>
          </dd>
        </div>
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <rect x="2.5" y="2.5" width="5" height="5" />
              <rect x="10.5" y="2.5" width="5" height="5" />
              <rect x="2.5" y="10.5" width="5" height="5" />
              <rect x="10.5" y="10.5" width="5" height="5" />
            </svg>
            职业种类
          </dt>
          <dd>
            <b>{stats.length}</b>
            <span className="pp-unit">种</span>
            <span className="pp-state">
              最大一业 {stats.length > 0 ? stats[0].name : "—"} {max} 人
            </span>
          </dd>
        </div>
      </dl>
      <section className="pp-module">
        <div className="pp-module-head">
          <h3>百业</h3>
          <span>按人数排序 · 点行筛选名录</span>
        </div>
        <div className="pp-list">
          {stats.map((row) => {
            const active = occupationFilter === row.name;
            return (
              <button
                key={row.name}
                type="button"
                className="pp-line"
                aria-pressed={active}
                onClick={() => setOccupationFilter(active ? ALL_FILTER : row.name)}
                title={"筛选：" + row.name}
              >
                <span className="pp-line-label">{row.name}</span>
                <progress className="pp-bar" value={row.count} max={max} data-tone={active ? "accent" : undefined} />
                <span className="pp-line-value">{row.count}</span>
              </button>
            );
          })}
        </div>
      </section>
      {occupationFilter !== ALL_FILTER && (
        <div className="pp-controls">
          <button type="button" className="pp-btn" onClick={() => setOccupationFilter(ALL_FILTER)}>
            清除筛选（{occupationFilter}）
          </button>
        </div>
      )}
    </div>
  );
}
