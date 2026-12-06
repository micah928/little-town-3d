import { useSimulationStore } from "../../render/store/useSimulationStore";
import type { TradeTransaction } from "../../simulation/economy/transactions/transaction-types";
import {
  formatClock,
  formatMoney,
  formatNumber,
  goodsName,
  goodsUnit,
  shortId,
  TRANSACTION_STATUS_LABELS,
  useEconomyPoll,
} from "./economy-format";
import { shichenForMinute } from "../time/shichen";

interface TransactionView {
  id: string;
  minute: number;
  buyer: string;
  seller: string;
  goods: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  total: number;
  status: TradeTransaction["status"];
  reason: string;
}

function readTransactions(): TransactionView[] | null {
  const sim = useSimulationStore.getState().simulation;
  if (!sim) return null;
  return sim.economy.transactions
    .list(20)
    .slice()
    .reverse()
    .map((entry) => ({
      id: entry.id,
      minute: entry.timestamp,
      buyer: shortId(entry.buyerId),
      seller: shortId(entry.sellerId),
      goods: goodsName(sim, entry.goodsId),
      quantity: entry.quantity,
      unit: goodsUnit(sim, entry.goodsId),
      unitPrice: entry.unitPrice,
      total: entry.totalAmount,
      status: entry.status,
      reason: entry.failureReason ?? "",
    }));
}

function transactionKey(rows: TransactionView[] | null): string {
  if (!rows) return "none";
  let body = "";
  for (const row of rows) body += row.id + row.status + row.total + "|";
  return body;
}

export function TransactionPanel() {
  const rows = useEconomyPoll(readTransactions, transactionKey);

  if (!rows || rows.length === 0) {
    return (
      <section className="panel eco-panel">
        <h2 className="panel-title">出入账</h2>
        <p className="empty-hint">暂无数据：还没有开张的买卖。</p>
      </section>
    );
  }

  const completed = rows.filter((row) => row.status === "completed");
  let revenue = 0;
  for (const row of completed) revenue += row.total;

  return (
    <section className="panel eco-panel">
      <h2 className="panel-title">出入账</h2>
      <p className="panel-note">
        最近 {formatNumber(rows.length)} 笔 · 已成 {formatNumber(completed.length)} 笔 · 货款合计{" "}
        {formatMoney(revenue)}
      </p>
      <div className="eco-scroll">
        <table className="transport-table eco-table">
          <thead>
            <tr>
              <th>时辰</th>
              <th>买方</th>
              <th>卖方</th>
              <th>货品</th>
              <th>数量</th>
              <th>单价</th>
              <th>总额</th>
              <th>成否</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td title={formatClock(row.minute)}>{shichenForMinute(row.minute).quarterLabel}</td>
                <td>{row.buyer}</td>
                <td>{row.seller}</td>
                <td>{row.goods}</td>
                <td>
                  {formatNumber(row.quantity)} {row.unit}
                </td>
                <td>{formatNumber(row.unitPrice)} 文</td>
                <td>{formatMoney(row.total)}</td>
                <td>
                  <span className={"eco-tag eco-tag--" + row.status}>
                    {TRANSACTION_STATUS_LABELS[row.status]}
                  </span>
                  {row.reason ? <span className="eco-sub"> {row.reason}</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
