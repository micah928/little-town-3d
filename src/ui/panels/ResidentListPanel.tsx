import { useMemo } from "react";
import { useSimulationStore } from "../../render/store/useSimulationStore";
import { useTownStore } from "../../render/store/useTownStore";
import {
  ACTIVITY_LABELS,
  type ActivityType,
} from "../../simulation/schedules/activity-types";
import { ALL_FILTER, useResidentUiStore } from "../stores/resident-ui-store";

/** Rows rendered at once; the list stays scrollable, the DOM stays small. */
const MAX_VISIBLE = 50;

/** Search by name/id/occupation/household/place/activity, all client-side. */
export function ResidentListPanel() {
  const rows = useSimulationStore((s) => s.rows);
  const selectedId = useSimulationStore((s) => s.selectedResidentId);
  const selectResident = useSimulationStore((s) => s.selectResident);
  const search = useResidentUiStore((s) => s.search);
  const occupationFilter = useResidentUiStore((s) => s.occupationFilter);
  const activityFilter = useResidentUiStore((s) => s.activityFilter);
  const setSearch = useResidentUiStore((s) => s.setSearch);
  const setOccupationFilter = useResidentUiStore((s) => s.setOccupationFilter);
  const setActivityFilter = useResidentUiStore((s) => s.setActivityFilter);

  const occupations = useMemo(() => {
    const names = new Set(rows.map((row) => row.occupationName));
    return [...names].sort((a, b) => a.localeCompare(b, "zh-Hans-CN"));
  }, [rows]);

  const activities = useMemo(() => {
    const present = new Set(rows.map((row) => row.activity));
    return [...present].sort();
  }, [rows]);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    // Name and id first, then everything else a field worker would say out
    // loud: "the Xu household", "the pharmacy", "walking to the bridge".
    const haystacks = (row: (typeof rows)[number]) => [
      row.name,
      row.id,
      row.occupationName,
      row.householdName,
      row.activityLabel,
      row.locationLabel,
      row.destinationLabel,
    ];
    return rows.filter((row) => {
      if (needle && !haystacks(row).some((field) => field.toLowerCase().includes(needle))) {
        return false;
      }
      if (occupationFilter !== ALL_FILTER && row.occupationName !== occupationFilter) return false;
      if (activityFilter !== ALL_FILTER && row.activity !== activityFilter) return false;
      return true;
    });
  }, [rows, search, occupationFilter, activityFilter]);

  const visible = filtered.slice(0, MAX_VISIBLE);
  const pending = filtered.filter((row) => row.travelState === "pending-navigation").length;

  // Selecting a row also frames the walker in the scene, so a name in the
  // roster and the figure on the street are the same object.
  const selectAndFocus = (residentId: string): void => {
    selectResident(residentId);
    const transform = useSimulationStore.getState().simulation?.engine.pedestrianTransform(residentId);
    if (!transform) return;
    // Look along the walker's heading instead of across the block: a street-level
    // framing keeps the figure visible where a diagonal shot would hit a roof.
    useTownStore.getState().focusOn(
      { x: transform.position.x, z: transform.position.z },
      {
        distance: 10,
        height: 5,
        y: transform.position.y + 0.8,
        along: { x: -Math.sin(transform.rotation), z: -Math.cos(transform.rotation) }
      }
    );
  };

  return (
    <div className="panel pp-panel" data-pp-frame="record">
      <h2 className="panel-title">人物名录</h2>
      <p className="pp-subtitle">
        命中 {filtered.length} / {rows.length} 人 · 待出行 {pending} 人
        {filtered.length > MAX_VISIBLE ? " · 显示前 " + MAX_VISIBLE + " 人" : ""}
      </p>
      <dl className="pp-metrics">
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <circle cx="6.5" cy="5" r="1.9" />
              <path d="M2.8 14c0-2.2 1.7-3.6 3.7-3.6s3.7 1.4 3.7 3.6" />
              <path d="M13.5 5.4v4.2M13.5 11.6v.5" />
            </svg>
            命中
          </dt>
          <dd>
            <b>{filtered.length}</b>
            <span className="pp-unit">人</span>
            <span className="pp-state">名册 {rows.length} 人</span>
          </dd>
        </div>
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M2.5 9h13M2.5 9l3-3M2.5 9l3 3" />
            </svg>
            待出行
          </dt>
          <dd>
            <b>{pending}</b>
            <span className="pp-unit">人</span>
            <span className="pp-state">命中范围内待导航</span>
          </dd>
        </div>
      </dl>
      <div className="pp-filters">
        <input
          className="pp-search"
          type="text"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="搜索姓名 / ID / 职业 / 家庭 / 地点"
        />
        <select
          className="pp-select"
          value={occupationFilter}
          onChange={(event) => setOccupationFilter(event.target.value)}
        >
          <option value={ALL_FILTER}>全部职业</option>
          {occupations.map((name) => (
            <option key={name} value={name}>{name}</option>
          ))}
        </select>
        <select
          className="pp-select"
          value={activityFilter}
          onChange={(event) => setActivityFilter(event.target.value)}
        >
          <option value={ALL_FILTER}>全部活动</option>
          {activities.map((activity) => (
            <option key={activity} value={activity}>
              {ACTIVITY_LABELS[activity as ActivityType] ?? activity}
            </option>
          ))}
        </select>
      </div>
      <section className="pp-module">
        <div className="pp-module-head">
          <h3>名录</h3>
          <span>{visible.length} / {filtered.length} 人</span>
        </div>
        <div className="pp-scroll">
          <div className="pp-list">
            {visible.length === 0 && <p className="pp-empty">没有符合条件的居民</p>}
            {visible.map((row) => (
              <button
                key={row.id}
                type="button"
                className="pp-item pp-item--stack"
                aria-pressed={row.id === selectedId}
                onClick={() => selectAndFocus(row.id)}
              >
                <span className="pp-item-name">
                  {row.name}
                  {row.travelState === "pending-navigation" && (
                    <span className="pp-badge" data-tone="pending">待出行</span>
                  )}
                </span>
                <span className="pp-item-note">
                  {row.occupationName} · {row.activityLabel}
                </span>
                <span className="pp-item-note">→ {row.destinationLabel || row.locationLabel}</span>
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
