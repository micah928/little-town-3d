import { useState } from "react";
import { useSimulationStore } from "../../render/store/useSimulationStore";
import {
  BUSINESS_STATE_FILTERS,
  filterBusinesses,
  groupBusinesses,
  type BusinessStateFilter,
} from "./business-list-model";
import type { EconomyBusinessRow } from "../../simulation/economy/economy-types";
import { useEconomyUiStore } from "../stores/economy-ui-store";
import {
  formatMoney,
  formatNumber,
  OPERATING_STATE_LABELS,
  useEconomyPoll,
} from "./economy-format";
import { UI_TERMS } from "../labels/bianjing-labels";

const MAX_ROWS = 96;
const GROUP_CAP = 10;



const STATE_RANK: Record<EconomyBusinessRow["operatingState"], number> = {
  open: 0,
  preparing: 1,
  out_of_stock: 2,
  closing: 3,
  paused: 4,
  closed: 5,
};

interface BusinessListData {
  rows: EconomyBusinessRow[];
  total: number;
  open: number;
}

function readBusinessList(): BusinessListData | null {
  const sim = useSimulationStore.getState().simulation;
  if (!sim) return null;
  const all = sim.engine.economyBusinesses();
  const sorted = all
    .slice()
    .sort((left, right) => STATE_RANK[left.operatingState] - STATE_RANK[right.operatingState] || right.revenue - left.revenue);
  const open = all.filter((row) => row.operatingState === "open").length;
  return { rows: sorted.slice(0, MAX_ROWS), total: all.length, open };
}

function businessListKey(data: BusinessListData | null): string {
  if (!data) return "none";
  let body = data.total + ":" + data.open + ":";
  for (const row of data.rows) {
    body += row.id + row.operatingState + row.presentStaff + row.stockUnits + row.accountBalance + row.revenue + "|";
  }
  return body;
}

export function BusinessListPanel() {
  const data = useEconomyPoll(readBusinessList, businessListKey);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<BusinessStateFilter>("all");

  if (!data || data.rows.length === 0) {
    return (
      <section className="panel eco-panel">
        <h2 className="panel-title">铺户名录</h2>
        <p className="empty-hint">暂无数据：城里还没有开张的铺子。</p>
      </section>
    );
  }

  const openRow = (id: string): void => {
    const ui = useEconomyUiStore.getState();
    ui.selectBusiness(id);
    ui.setPanel("businesses");
  };

  const rows = filterBusinesses(data.rows, query, filter);
  const groups = groupBusinesses(rows);

  return (
    <section className="panel eco-panel">
      <h2 className="panel-title">铺户名录</h2>
      <p className="panel-note">
        共 {formatNumber(data.total)} 家 · 在岗营业 {formatNumber(data.open)} 家（店里没人才算歇业）· 筛出 {formatNumber(rows.length)} 家 ·
        按业态分组，组内按{UI_TERMS.businessState}与流水排序
      </p>
      <div className="eco-filter">
        <input
          type="search"
          value={query}
          placeholder="搜字号或业态"
          onChange={(event) => setQuery(event.target.value)}
        />
        {BUSINESS_STATE_FILTERS.map((item) => (
          <button
            key={item.key}
            type="button"
            className={"chip-btn" + (filter === item.key ? " is-on" : "")}
            onClick={() => setFilter(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div className="eco-scroll">
        {rows.length === 0 ? (
          <p className="empty-hint">没有符合条件的铺子。</p>
        ) : (
          groups.map(([tradeLabel, groupRows]) => (
            <details key={tradeLabel} className="eco-group" open={query.trim().length > 0}>
              <summary>
                {tradeLabel} <em>{formatNumber(groupRows.length)}</em>
              </summary>
              <table className="transport-table eco-table">
                <tbody>
                  {groupRows.slice(0, GROUP_CAP).map((row) => (
                    <tr
                      key={row.id}
                      className="eco-row"
                      tabIndex={0}
                      onClick={() => openRow(row.id)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") openRow(row.id);
                      }}
                    >
                      <td title={row.name + " · " + UI_TERMS.shopStock + " " + formatNumber(row.stockUnits) + " 件"}>{row.name}</td>
                      <td>
                        <span className={"eco-tag eco-tag--" + row.operatingState}>
                          {OPERATING_STATE_LABELS[row.operatingState]}
                        </span>
                      </td>
                      <td>{formatNumber(row.presentStaff)}/{formatNumber(row.staff)}</td>
                      <td>{formatMoney(row.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {groupRows.length > GROUP_CAP ? (
                <p className="panel-note">
                  另有 {formatNumber(groupRows.length - GROUP_CAP)} 家未列出，用搜索定位。
                </p>
              ) : null}
            </details>
          ))
        )}
      </div>
    </section>
  );
}
