import { useSimulationStore } from "../../render/store/useSimulationStore";
import type { EconomyInventoryRow } from "../../simulation/economy/economy-types";
import {
  businessName,
  formatNumber,
  formatWeight,
  percent,
  percentLabel,
  shortId,
  useEconomyPoll,
} from "./economy-format";
import { UI_TERMS } from "../labels/bianjing-labels";

const SHOWN_ROWS = 24;

interface InventoryView {
  id: string;
  owner: string;
  location: string;
  units: number;
  weightKg: number;
  capacityUnits: number;
  lines: number;
  ratio: number;
}

interface InventoryData {
  rows: InventoryView[];
  total: number;
  units: number;
  capacityUnits: number;
  lines: number;
  full: number;
}

function readInventory(): InventoryData | null {
  const sim = useSimulationStore.getState().simulation;
  if (!sim) return null;
  const raw: EconomyInventoryRow[] = sim.economy.inventoryRows();
  let units = 0;
  let capacityUnits = 0;
  let lines = 0;
  let full = 0;
  const view: InventoryView[] = raw.map((row) => {
    units += row.units;
    capacityUnits += row.capacityUnits;
    lines += row.lines;
    const ratio = percent(row.units, row.capacityUnits);
    if (ratio >= 80) full += 1;
    return {
      id: row.id,
      owner: businessName(sim, row.ownerId),
      location: shortId(row.locationId),
      units: row.units,
      weightKg: row.weightKg,
      capacityUnits: row.capacityUnits,
      lines: row.lines,
      ratio,
    };
  });
  view.sort((left, right) => right.ratio - left.ratio);
  return { rows: view.slice(0, SHOWN_ROWS), total: view.length, units, capacityUnits, lines, full };
}

function inventoryKey(data: InventoryData | null): string {
  if (!data) return "none";
  let body = data.total + ":" + data.units + ":" + data.capacityUnits + ":";
  for (const row of data.rows) body += row.id + row.units + row.weightKg + row.lines + "|";
  return body;
}

export function InventoryPanel() {
  const data = useEconomyPoll(readInventory, inventoryKey);

  if (!data || data.rows.length === 0) {
    return (
      <section className="panel eco-panel">
        <h2 className="panel-title">{UI_TERMS.shopStock}</h2>
        <p className="empty-hint">暂无数据：城中尚无货栈与货架。</p>
      </section>
    );
  }

  return (
    <section className="panel eco-panel">
      <h2 className="panel-title">{UI_TERMS.shopStock}</h2>
      <p className="panel-note">
        共 {formatNumber(data.total)} 处存货点 · 存件 {formatNumber(data.units)} 件 / 仓容{" "}
        {formatNumber(data.capacityUnits)} 件 · 货色 {formatNumber(data.lines)} 行 · 装到八成以上{" "}
        {formatNumber(data.full)} 处
      </p>
      <div className="eco-scroll">
        <table className="transport-table eco-table">
          <thead>
            <tr>
              <th>货主</th>
              <th>地点</th>
              <th>件数</th>
              <th>重量</th>
              <th>仓容</th>
              <th>货色</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((row) => (
              <tr key={row.id}>
                <td>{row.owner}</td>
                <td>{row.location}</td>
                <td>{formatNumber(row.units)}</td>
                <td>{formatWeight(row.weightKg)}</td>
                <td>
                  <span className="eco-bar" title={formatNumber(row.units) + " / " + formatNumber(row.capacityUnits)}>
                    <span
                      className={row.ratio >= 80 ? "eco-bar-fill eco-bar-fill--full" : "eco-bar-fill"}
                      style={{ width: percentLabel(row.ratio) }}
                    />
                  </span>
                  <span className={row.ratio >= 80 ? "eco-bar-value eco-warn" : "eco-bar-value"}>
                    {percentLabel(row.ratio)}
                  </span>
                </td>
                <td>{formatNumber(row.lines)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
