import { useSimulationStore } from "../../render/store/useSimulationStore";
import type { ProductionOrder } from "../../simulation/economy/production/production-types";
import type { TownSimulation } from "../../simulation/initialize-town-simulation";
import {
  businessName,
  formatClock,
  formatNumber,
  goodsName,
  PRODUCTION_STATUS_LABELS,
  shortId,
  useEconomyPoll,
} from "./economy-format";
import { shichenForMinute } from "../time/shichen";

interface ProductionView {
  id: string;
  business: string;
  goods: string;
  quantity: number;
  status: string;
  statusKey: string;
  started: string;
  startedTitle: string;
  completed: string;
  completedTitle: string;
  reason: string;
}

interface ProductionData {
  running: ProductionView[];
  history: ProductionView[];
}

function toView(sim: TownSimulation, order: ProductionOrder): ProductionView {
  const recipe = sim.economy.recipes.get(order.recipeId);
  return {
    id: shortId(order.id),
    business: businessName(sim, order.businessId),
    goods: recipe ? goodsName(sim, recipe.outputGoodsId) : order.recipeId,
    quantity: order.outputQuantity,
    status: PRODUCTION_STATUS_LABELS[order.status],
    statusKey: order.status,
    started: order.startedAt === undefined ? "—" : shichenForMinute(order.startedAt).quarterLabel,
    startedTitle: order.startedAt === undefined ? "" : formatClock(order.startedAt),
    completed: order.completedAt === undefined ? "—" : shichenForMinute(order.completedAt).quarterLabel,
    completedTitle: order.completedAt === undefined ? "" : formatClock(order.completedAt),
    reason: order.failureReason ?? "",
  };
}

function readProduction(): ProductionData | null {
  const sim = useSimulationStore.getState().simulation;
  if (!sim) return null;
  const active = sim.economy.production.active();
  const running = active.map((order) => toView(sim, order));
  const runningIds = new Set(active.map((order) => order.id));
  const history = sim.economy.production
    .list(12)
    .filter((order) => !runningIds.has(order.id))
    .slice()
    .reverse()
    .map((order) => toView(sim, order));
  return { running, history };
}

function productionKey(data: ProductionData | null): string {
  if (!data) return "none";
  const part = (rows: ProductionView[]): string =>
    rows.map((row) => row.id + row.statusKey + row.quantity).join("|");
  return part(data.running) + ":" + part(data.history);
}

function ProductionTable({ rows, empty }: { rows: ProductionView[]; empty: string }) {
  if (rows.length === 0) return <p className="empty-hint">暂无数据：{empty}</p>;
  return (
    <div className="eco-scroll">
      <table className="transport-table eco-table">
        <thead>
          <tr>
            <th>工单</th>
            <th>作坊</th>
            <th>出品</th>
            <th>数量</th>
            <th>状态</th>
            <th>起工</th>
            <th>完工</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>{row.id}</td>
              <td>{row.business}</td>
              <td>{row.goods}</td>
              <td>{formatNumber(row.quantity)}</td>
              <td>
                <span className={"eco-tag eco-tag--" + row.statusKey}>{row.status}</span>
                {row.reason ? <span className="eco-sub"> {row.reason}</span> : null}
              </td>
              <td title={row.startedTitle}>{row.started}</td>
              <td title={row.completedTitle}>{row.completed}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ProductionPanel() {
  const data = useEconomyPoll(readProduction, productionKey);

  if (!data) {
    return (
      <section className="panel eco-panel">
        <h2 className="panel-title">作坊</h2>
        <p className="empty-hint">暂无数据：模拟尚未就绪。</p>
      </section>
    );
  }

  return (
    <section className="panel eco-panel">
      <h2 className="panel-title">作坊</h2>
      <p className="panel-note">
        在办 {formatNumber(data.running.length)} 单 · 下面列出最近 {formatNumber(data.history.length)} 单旧工
      </p>
      <h3 className="panel-subtitle">进行中</h3>
      <ProductionTable rows={data.running} empty="眼下没有开炉的工单。" />
      <h3 className="panel-subtitle">旧工单</h3>
      <ProductionTable rows={data.history} empty="还没有完工的工单。" />
    </section>
  );
}
