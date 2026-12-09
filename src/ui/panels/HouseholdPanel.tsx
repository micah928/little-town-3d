import { useMemo } from "react";
import { useSimulationStore } from "../../render/store/useSimulationStore";

interface HouseholdGroup {
  name: string;
  members: Array<{ id: string; name: string; age: number; occupationName: string }>;
}

/** Households keep the selected resident's one on top, then the largest. */
const MAX_HOUSEHOLDS = 6;

export function HouseholdPanel() {
  const rows = useSimulationStore((s) => s.rows);
  const selectedId = useSimulationStore((s) => s.selectedResidentId);
  const selectResident = useSimulationStore((s) => s.selectResident);
  const selectedHousehold = useMemo(
    () => rows.find((row) => row.id === selectedId)?.householdName,
    [rows, selectedId]
  );

  const groups = useMemo(() => {
    const map = new Map<string, HouseholdGroup>();
    for (const row of rows) {
      let group = map.get(row.householdName);
      if (!group) {
        group = { name: row.householdName, members: [] };
        map.set(row.householdName, group);
      }
      group.members.push({ id: row.id, name: row.name, age: row.age, occupationName: row.occupationName });
    }
    return [...map.values()].sort(
      (a, b) => b.members.length - a.members.length || a.name.localeCompare(b.name, "zh-Hans-CN")
    );
  }, [rows]);

  const visible = useMemo(() => {
    if (!selectedHousehold) return groups.slice(0, MAX_HOUSEHOLDS);
    const own = groups.find((group) => group.name === selectedHousehold);
    const rest = groups.filter((group) => group.name !== selectedHousehold);
    return [...(own ? [own] : []), ...rest].slice(0, MAX_HOUSEHOLDS);
  }, [groups, selectedHousehold]);

  const largest = groups.reduce((best, group) => Math.max(best, group.members.length), 0);
  const average = groups.length > 0 ? (rows.length / groups.length).toFixed(1) : "0.0";

  return (
    <div className="panel pp-panel" data-pp-frame="record">
      <h2 className="panel-title">户口亲缘</h2>
      <p className="pp-subtitle">
        共 {groups.length} 户 · {rows.length} 人 · 点成员切换详情
      </p>
      <dl className="pp-metrics">
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M2.5 8L9 3l6.5 5" />
              <path d="M4.5 8v7h9V8" />
            </svg>
            户数
          </dt>
          <dd>
            <b>{groups.length}</b>
            <span className="pp-unit">户</span>
            <span className="pp-state">户均 {average} 人 / 户</span>
          </dd>
        </div>
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <circle cx="6.5" cy="6" r="2.4" />
              <circle cx="12.5" cy="7" r="2" />
              <path d="M2.5 14c0-2.3 1.9-3.9 4-3.9s4 1.6 4 3.9" />
            </svg>
            最大一户
          </dt>
          <dd>
            <b>{largest}</b>
            <span className="pp-unit">人</span>
            <span className="pp-state">
              在册 {rows.length} 人 · 列出 {visible.length} 户
            </span>
          </dd>
        </div>
      </dl>
      <section className="pp-module">
        <div className="pp-module-head">
          <h3>户册</h3>
          <span>按人数排序 · 前 {MAX_HOUSEHOLDS} 户</span>
        </div>
        <div className="pp-scroll">
        {visible.map((group) => (
          <div
            key={group.name}
            className={group.name === selectedHousehold ? "pp-block is-active" : "pp-block"}
          >
            <div className="pp-block-head">
              {group.name}
              <span>{group.members.length} 人</span>
            </div>
            <div className="pp-chips">
              {group.members.map((member) => (
                <button
                  key={member.id}
                  type="button"
                  className="pp-chip"
                  aria-pressed={member.id === selectedId}
                  onClick={() => selectResident(member.id)}
                  title={member.occupationName + " · " + member.age + " 岁"}
                >
                  {member.name}
                </button>
              ))}
            </div>
          </div>
        ))}
        </div>
      </section>
    </div>
  );
}
