import { useSimulationStore } from "../../render/store/useSimulationStore";
import { useEconomyUiStore, type EconomyLayerId } from "../stores/economy-ui-store";
import type { EconomyEvent } from "../../simulation/economy/economy-events";
import type { EconomySummary } from "../../simulation/economy/economy-types";
import {
  describePayload,
  EVENT_TYPE_LABELS,
  formatClock,
  formatMoney,
  formatNumber,
  useEconomyPoll,
} from "./economy-format";
import { UI_TERMS } from "../labels/bianjing-labels";
import { shichenForMinute } from "../time/shichen";

type LayerKey = "showBusinesses" | "showStock" | "showProcurement" | "showProduction" | "showGoodsFlow" | "showCustomers" | "showShortages";

const LAYERS: { id: EconomyLayerId; label: string; key: LayerKey }[] = [
  { id: "businesses", label: "商业分布", key: "showBusinesses" },
  { id: "stock", label: UI_TERMS.shopStock, key: "showStock" },
  { id: "procurement", label: "采办路线", key: "showProcurement" },
  { id: "production", label: "生产区域", key: "showProduction" },
  { id: "goodsFlow", label: "货物流向", key: "showGoodsFlow" },
  { id: "customers", label: "顾客活动", key: "showCustomers" },
  { id: "shortages", label: "缺货区域", key: "showShortages" },
];

interface OverviewData {
  summary: EconomySummary;
  shortages: number;
  events: EconomyEvent[];
}

function readOverview(): OverviewData | null {
  const sim = useSimulationStore.getState().simulation;
  if (!sim) return null;
  const summary = sim.engine.economySummary();
  if (!summary) return null;
  const shortages = sim.economy
    .marketRows()
    .filter((row) => row.state === "low" || row.state === "out_of_stock").length;
  return { summary, shortages, events: sim.economy.events.recent(8) };
}

function overviewKey(data: OverviewData | null): string {
  if (!data) return "none";
  const { summary } = data;
  const lastEvent = data.events[data.events.length - 1];
  return [
    summary.minute,
    summary.openBusinesses,
    summary.outOfStockBusinesses,
    summary.transactions.completed,
    summary.transactions.revenue,
    summary.stockUnits,
    summary.stockValue,
    summary.procurement.open,
    summary.production.completed,
    summary.moneySupply,
    data.shortages,
    data.events.length,
    lastEvent ? lastEvent.id : "",
  ].join(":");
}

export function EconomyOverviewPanel() {
  const data = useEconomyPoll(readOverview, overviewKey);
  const ui = useEconomyUiStore();
  const toggleLayer = useEconomyUiStore((state) => state.toggleLayer);

  if (!data) {
    return (
      <section className="panel eco-panel">
        <h2 className="panel-title">市廛账簿</h2>
        <p className="empty-hint">暂无数据：模拟尚未就绪。</p>
      </section>
    );
  }

  const { summary } = data;
  const events = data.events.slice().reverse();

  return (
    <section className="panel eco-panel">
      <h2 className="panel-title">市廛账簿</h2>
      <p className="panel-note">
        第 {formatNumber(summary.dayIndex)} 日{" "}
        <span title={formatClock(summary.minuteOfDay)}>{shichenForMinute(summary.minuteOfDay).primaryLabel}</span>
        {" "}· 全城 {formatNumber(summary.businesses)} 家商铺 ·{" "}
        {formatNumber(summary.goodsKinds)} 类货物
      </p>
      <div className="stat-grid">
        <div>
          <b>{formatNumber(summary.openBusinesses)}</b>
          <span>营业中</span>
        </div>
        <div>
          <b>{formatNumber(summary.outOfStockBusinesses)}</b>
          <span>缺货铺</span>
        </div>
        <div>
          <b>{formatNumber(data.shortages)}</b>
          <span>短缺警告</span>
        </div>
        <div>
          <b>{formatNumber(summary.transactions.completed)}</b>
          <span>成交笔数</span>
        </div>
        <div>
          <b>{formatMoney(summary.transactions.revenue)}</b>
          <span>成交货款</span>
        </div>
        <div>
          <b>{formatNumber(summary.transactions.unitsSold)}</b>
          <span>售出件数</span>
        </div>
        <div>
          <b>{formatNumber(summary.stockUnits)}</b>
          <span>{UI_TERMS.shopStock}件数</span>
        </div>
        <div>
          <b>{formatMoney(summary.stockValue)}</b>
          <span>{UI_TERMS.shopStock}值</span>
        </div>
        <div>
          <b>{formatNumber(summary.procurement.open)}</b>
          <span>在办进货</span>
        </div>
        <div>
          <b>{formatNumber(summary.production.started)}</b>
          <span>开工作坊</span>
        </div>
        <div>
          <b>{formatNumber(summary.production.completed)}</b>
          <span>完工工单</span>
        </div>
        <div>
          <b>{formatNumber(summary.supply.open)}</b>
          <span>外来货源</span>
        </div>
      </div>
      <p className="panel-note">
        市面铜钱 {formatMoney(summary.moneySupply)} · 官本 {formatMoney(summary.operatorBalance)} · 户数{" "}
        {formatNumber(summary.households)}
      </p>
      <h3 className="panel-subtitle">地图图层</h3>
      <div className="eco-layer-strip">
        {LAYERS.map((layer) => (
          <button
            key={layer.id}
            type="button"
            className={ui[layer.key] ? "eco-layer eco-layer--on" : "eco-layer"}
            aria-pressed={ui[layer.key]}
            onClick={() => toggleLayer(layer.id)}
          >
            {layer.label}
          </button>
        ))}
      </div>
      <h3 className="panel-subtitle">最近动静</h3>
      {events.length === 0 ? (
        <p className="empty-hint">暂无数据</p>
      ) : (
        <ul className="eco-event-list">
          {events.map((event) => (
            <li key={event.id}>
              <span className="eco-event-time" title={formatClock(event.timestamp)}>{shichenForMinute(event.timestamp).quarterLabel}</span>
              <span className="eco-event-type">{EVENT_TYPE_LABELS[event.type]}</span>
              <span className="eco-event-detail">{describePayload(event.payload, event.type)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}