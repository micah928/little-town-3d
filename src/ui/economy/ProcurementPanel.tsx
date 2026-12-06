import { useSimulationStore } from "../../render/store/useSimulationStore";
import {
  formatMoney,
  formatNumber,
  goodsName,
  goodsUnit,
  PURCHASE_STATUS_LABELS,
  shortId,
  SUPPLY_STATUS_LABELS,
  useEconomyPoll,
} from "./economy-format";
import { UI_TERMS } from "../labels/bianjing-labels";

interface ProcurementRowView {
  id: string;
  goods: string;
  quantity: number;
  unit: string;
  total: number;
  statusLabel: string;
  statusKey: string;
  reason: string;
  partner: string;
}

interface ProcurementData {
  orders: ProcurementRowView[];
  supplies: ProcurementRowView[];
  open: number;
}

function readProcurement(): ProcurementData | null {
  const sim = useSimulationStore.getState().simulation;
  if (!sim) return null;
  const orders = sim.economy.procurement
    .list(8)
    .slice()
    .reverse()
    .map((order) => ({
      id: shortId(order.id),
      goods: goodsName(sim, order.goodsId),
      quantity: order.quantity,
      unit: goodsUnit(sim, order.goodsId),
      total: order.totalCost,
      statusLabel: PURCHASE_STATUS_LABELS[order.status],
      statusKey: order.status,
      reason: order.failureReason ?? "",
      partner: order.supplierId,
    }));
  const supplies = sim.economy.externalSupply
    .list(8)
    .slice()
    .reverse()
    .map((order) => ({
      id: shortId(order.id),
      goods: goodsName(sim, order.goodsId),
      quantity: order.quantity,
      unit: goodsUnit(sim, order.goodsId),
      total: order.totalCost,
      statusLabel: SUPPLY_STATUS_LABELS[order.status],
      statusKey: order.status,
      reason: order.failureReason ?? "",
      partner: order.warehouseId,
    }));
  return { orders, supplies, open: sim.economy.procurement.open().length };
}

function procurementKey(data: ProcurementData | null): string {
  if (!data) return "none";
  const join = (rows: ProcurementRowView[]): string =>
    rows.map((row) => row.id + row.statusKey + row.total + row.quantity).join("|");
  return data.open + ":" + join(data.orders) + ":" + join(data.supplies);
}

function OrderTable({ rows, empty }: { rows: ProcurementRowView[]; empty: string }) {
  if (rows.length === 0) return <p className="empty-hint">暂无数据：{empty}</p>;
  return (
    <div className="eco-scroll">
      <table className="transport-table eco-table">
        <thead>
          <tr>
            <th>单号</th>
            <th>货品</th>
            <th>数量</th>
            <th>金额</th>
            <th>往来</th>
            <th>{UI_TERMS.orderState}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>{row.id}</td>
              <td>{row.goods}</td>
              <td>
                {formatNumber(row.quantity)} {row.unit}
              </td>
              <td>{formatMoney(row.total)}</td>
              <td>{shortId(row.partner)}</td>
              <td>
                <span className={"eco-tag eco-tag--" + row.statusKey}>{row.statusLabel}</span>
                {row.reason ? <span className="eco-sub"> {row.reason}</span> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ProcurementPanel() {
  const data = useEconomyPoll(readProcurement, procurementKey);

  if (!data) {
    return (
      <section className="panel eco-panel">
        <h2 className="panel-title">{UI_TERMS.procurement}</h2>
        <p className="empty-hint">暂无数据：模拟尚未就绪。</p>
      </section>
    );
  }

  return (
    <section className="panel eco-panel">
      <h2 className="panel-title">{UI_TERMS.procurement}</h2>
      <p className="panel-note">在办 {formatNumber(data.open)} 单 · 下面各列最近 8 单</p>
      <h3 className="panel-subtitle">{UI_TERMS.procurementTrade}</h3>
      <OrderTable rows={data.orders} empty={"还没有发出" + UI_TERMS.purchaseOrder + "。"} />
      <h3 className="panel-subtitle">外来货源</h3>
      <OrderTable rows={data.supplies} empty="还没有码头水路来货。" />
    </section>
  );
}
