import { useSimulationStore } from "../../render/store/useSimulationStore";
import type { EconomyBusinessRow } from "../../simulation/economy/economy-types";
import type { MarketPriceRow, MarketStockState } from "../../simulation/economy/market/market-types";
import { formatMoney, formatNumber, MARKET_STATE_LABELS, percent, percentLabel, useEconomyPoll } from "./economy-format";
import { UI_TERMS } from "../labels/bianjing-labels";

interface TradeBar {
  key: string;
  label: string;
  revenue: number;
  count: number;
}

interface ChartsData {
  trades: TradeBar[];
  states: Array<{ key: MarketStockState; label: string; count: number }>;
  counts: Array<{ label: string; value: number }>;
  units: number;
  capacity: number;
}

const STATE_ORDER: MarketStockState[] = ["abundant", "normal", "low", "out_of_stock"];

function readCharts(): ChartsData | null {
  const sim = useSimulationStore.getState().simulation;
  if (!sim) return null;
  const rows: EconomyBusinessRow[] = sim.engine.economyBusinesses();
  const byTrade = new Map<string, TradeBar>();
  for (const row of rows) {
    const existing = byTrade.get(row.trade);
    if (existing) {
      existing.revenue += row.revenue;
      existing.count += 1;
    } else {
      byTrade.set(row.trade, { key: row.trade, label: row.tradeLabel, revenue: row.revenue, count: 1 });
    }
  }
  const trades = Array.from(byTrade.values()).sort((left, right) => right.revenue - left.revenue);
  const market: MarketPriceRow[] = sim.economy.marketRows();
  const states = STATE_ORDER.map((state) => ({
    key: state,
    label: MARKET_STATE_LABELS[state],
    count: market.filter((row) => row.state === state).length,
  }));
  const summary = sim.engine.economySummary();
  const inventories = sim.economy.inventoryRows();
  let units = 0;
  let capacity = 0;
  for (const inventory of inventories) {
    units += inventory.units;
    capacity += inventory.capacityUnits;
  }
  const counts = [
    { label: UI_TERMS.purchaseOrder, value: summary ? summary.procurement.created : 0 },
    { label: UI_TERMS.productionOrder, value: summary ? summary.production.started : 0 },
    { label: UI_TERMS.deals, value: summary ? summary.transactions.completed : 0 },
  ];
  return { trades, states, counts, units, capacity };
}

function chartsKey(data: ChartsData | null): string {
  if (!data) return "none";
  const trades = data.trades.map((trade) => trade.key + trade.revenue + trade.count).join("|");
  const states = data.states.map((state) => state.count).join(",");
  const counts = data.counts.map((count) => count.value).join(",");
  return trades + ":" + states + ":" + counts + ":" + data.units + ":" + data.capacity;
}

function Bar({ label, value, max, text, extra }: { label: string; value: number; max: number; text: string; extra?: string }) {
  const width = max > 0 ? percent(value, max) : 0;
  return (
    <div className="eco-chart-row">
      <span className="eco-chart-label">{label}</span>
      <span className="eco-chart-track">
        <span
          className={extra ? "eco-chart-fill " + extra : "eco-chart-fill"}
          style={{ width: percentLabel(width) }}
        />
      </span>
      <span className="eco-chart-value">{text}</span>
    </div>
  );
}

export function EconomyChartsPanel() {
  const data = useEconomyPoll(readCharts, chartsKey);

  if (!data) {
    return (
      <section className="panel eco-panel">
        <h2 className="panel-title">市廛图录</h2>
        <p className="empty-hint">暂无数据：模拟尚未就绪。</p>
      </section>
    );
  }

  const tradeMax = data.trades.reduce((best, trade) => Math.max(best, trade.revenue), 0);
  const stateMax = data.states.reduce((best, state) => Math.max(best, state.count), 0);
  const countMax = data.counts.reduce((best, count) => Math.max(best, count.value), 0);
  const usage = percent(data.units, data.capacity);

  return (
    <section className="panel eco-panel">
      <h2 className="panel-title">市廛图录</h2>
      <h3 className="panel-subtitle">各业态流水</h3>
      {data.trades.length === 0 ? (
        <p className="empty-hint">暂无数据</p>
      ) : (
        <div className="eco-chart-list">
          {data.trades.map((trade) => (
            <Bar
              key={trade.key}
              label={trade.label}
              value={trade.revenue}
              max={tradeMax}
              text={formatMoney(trade.revenue) + " · " + formatNumber(trade.count) + " 家"}
            />
          ))}
        </div>
      )}
      <h3 className="panel-subtitle">行情分布</h3>
      <div className="eco-chart-list">
        {data.states.map((state) => (
          <Bar
            key={state.key}
            label={state.label}
            value={state.count}
            max={stateMax}
            text={formatNumber(state.count) + " 类"}
            extra={"eco-chart-fill--" + state.key}
          />
        ))}
      </div>
      <h3 className="panel-subtitle">三本流水</h3>
      <div className="eco-chart-list">
        {data.counts.map((count) => (
          <Bar key={count.label} label={count.label} value={count.value} max={countMax} text={formatNumber(count.value) + " 单"} />
        ))}
      </div>
      <h3 className="panel-subtitle">{UI_TERMS.warehouseUsage}</h3>
      <div className="eco-chart-list">
        <Bar label={`全城${UI_TERMS.shopStock}`} value={usage} max={100} text={percentLabel(usage)} extra={usage >= 80 ? "eco-chart-fill--full" : undefined} />
      </div>
      <p className="panel-note">
        {UI_TERMS.stockUnits} {formatNumber(data.units)} / {UI_TERMS.warehouseCapacity} {formatNumber(data.capacity)} 件
      </p>
    </section>
  );
}
