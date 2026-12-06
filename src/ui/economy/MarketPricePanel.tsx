import { useSimulationStore } from "../../render/store/useSimulationStore";
import { GOODS_CATEGORY_LABELS, goodsUnitLabel } from "../../simulation/economy/catalog/goods-types";
import type { MarketPriceRow } from "../../simulation/economy/market/market-types";
import { formatNumber, MARKET_STATE_LABELS, useEconomyPoll } from "./economy-format";
import { UI_TERMS } from "../labels/bianjing-labels";

interface MarketData {
  rows: MarketPriceRow[];
  totalStock: number;
  shortKinds: number;
}

function readMarket(): MarketData | null {
  const sim = useSimulationStore.getState().simulation;
  if (!sim) return null;
  const rows = sim.economy.marketRows();
  let totalStock = 0;
  let shortKinds = 0;
  for (const row of rows) {
    totalStock += row.totalStock;
    if (row.state === "low" || row.state === "out_of_stock") shortKinds += 1;
  }
  return { rows, totalStock, shortKinds };
}

function marketKey(data: MarketData | null): string {
  if (!data) return "none";
  let body = "";
  for (const row of data.rows) {
    body += row.goodsId + row.state + row.lowestPrice + row.highestPrice + row.totalStock + row.demandScore + "|";
  }
  return body;
}

export function MarketPricePanel() {
  const data = useEconomyPoll(readMarket, marketKey);

  if (!data || data.rows.length === 0) {
    return (
      <section className="panel eco-panel">
        <h2 className="panel-title">时价</h2>
        <p className="empty-hint">暂无数据：市场尚未开张。</p>
      </section>
    );
  }

  return (
    <section className="panel eco-panel">
      <h2 className="panel-title">时价</h2>
      <p className="panel-note">
        共 {formatNumber(data.rows.length)} 类货物 · {UI_TERMS.shopStock}合计 {formatNumber(data.totalStock)} 件 · 缺货或偏低{" "}
        {formatNumber(data.shortKinds)} 类
      </p>
      <div className="eco-scroll">
        <table className="transport-table eco-table">
          <thead>
            <tr>
              <th>货品</th>
              <th>类别</th>
              <th>单位</th>
              <th>最低价</th>
              <th>最高价</th>
              <th>{UI_TERMS.shopStock}</th>
              <th>行情</th>
              <th>需货</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((row) => (
              <tr key={row.goodsId}>
                <td>{row.name}</td>
                <td>{GOODS_CATEGORY_LABELS[row.category] ?? row.category}</td>
                <td>{goodsUnitLabel(row.unit)}</td>
                <td>{formatNumber(row.lowestPrice)}</td>
                <td>{formatNumber(row.highestPrice)}</td>
                <td>{formatNumber(row.totalStock)}</td>
                <td>
                  <span className={"eco-tag eco-tag--" + row.state}>{MARKET_STATE_LABELS[row.state]}</span>
                </td>
                <td>{formatNumber(row.demandScore)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
