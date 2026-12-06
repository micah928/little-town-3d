import { useSimulationStore } from "../../render/store/useSimulationStore";
import type { BusinessOperatingState } from "../../simulation/economy/business/business-types";
import { useEconomyUiStore } from "../stores/economy-ui-store";
import {
  formatClock,
  formatMoney,
  formatNumber,
  goodsName,
  goodsUnit,
  OPERATING_STATE_LABELS,
  useEconomyPoll,
} from "./economy-format";
import { UI_TERMS } from "../labels/bianjing-labels";
import { shichenForMinute } from "../time/shichen";

interface DetailOffer {
  id: string;
  name: string;
  unitPrice: number;
  available: number;
  unit: string;
  active: boolean;
}

interface DetailRestock {
  goodsId: string;
  name: string;
  unit: string;
  target: number;
  safety: number;
  stock: number;
}

interface BusinessDetailData {
  id: string;
  name: string;
  tradeLabel: string;
  buildingId: string;
  ownerCount: number;
  staffCount: number;
  hours: string;
  hoursTitle: string;
  state: BusinessOperatingState;
  presentStaff: number;
  staff: number;
  accountBalance: number;
  revenue: number;
  unitsSold: number;
  offers: DetailOffer[];
  offerCount: number;
  restock: DetailRestock[];
}

function readDetail(id: string | null): BusinessDetailData | null {
  const sim = useSimulationStore.getState().simulation;
  if (!sim || !id) return null;
  const business = sim.economy.businessById(id);
  if (!business) return null;
  const row = sim.engine.economyBusinesses().find((entry) => entry.id === id) ?? null;
  const offers = sim.economy.offersOf(id).slice(0, 12).map((offer) => ({
    id: offer.id,
    name: goodsName(sim, offer.goodsId),
    unitPrice: offer.unitPrice,
    available: offer.availableQuantity,
    unit: goodsUnit(sim, offer.goodsId),
    active: offer.active,
  }));
  const restock = business.restockRules.map((rule) => ({
    goodsId: rule.goodsId,
    name: goodsName(sim, rule.goodsId),
    unit: goodsUnit(sim, rule.goodsId),
    target: rule.targetStock,
    safety: rule.safetyStock,
    stock: sim.economy.inventories.availableOf(business.inventoryId, rule.goodsId),
  }));
  return {
    id: business.id,
    name: business.name,
    tradeLabel: row ? row.tradeLabel : business.trade,
    buildingId: business.buildingId,
    ownerCount: business.ownerResidentIds.length,
    staffCount: business.staffResidentIds.length,
    hours:
      business.openingHours
        .map((span) => shichenForMinute(span.openMinute).primaryLabel + "–" + shichenForMinute(span.closeMinute).primaryLabel)
        .join("、") || "暂无",
    hoursTitle:
      business.openingHours
        .map((span) => formatClock(span.openMinute) + "–" + formatClock(span.closeMinute))
        .join("、") || "暂无",
    state: business.operatingState,
    presentStaff: row ? row.presentStaff : 0,
    staff: row ? row.staff : 0,
    accountBalance: row ? row.accountBalance : 0,
    revenue: row ? row.revenue : 0,
    unitsSold: row ? row.unitsSold : 0,
    offers,
    offerCount: row ? row.offerCount : offers.length,
    restock,
  };
}

function detailKey(data: BusinessDetailData | null): string {
  if (!data) return "none";
  const head = [
    data.id,
    data.state,
    data.presentStaff,
    data.accountBalance,
    data.revenue,
    data.unitsSold,
    data.offerCount,
  ].join(":");
  const offers = data.offers.map((offer) => [offer.id, offer.unitPrice, offer.available, offer.active].join(","));
  const restock = data.restock.map((rule) => rule.goodsId + rule.stock);
  return head + ":" + offers.join("|") + ":" + restock.join("|");
}

type BusinessDetailPanelProps = { businessId?: string };

export function BusinessDetailPanel({ businessId }: BusinessDetailPanelProps) {
  const selectedBusinessId = useEconomyUiStore((state) => state.selectedBusinessId);
  const targetId = businessId ?? selectedBusinessId;
  const data = useEconomyPoll(() => readDetail(targetId), detailKey, [targetId]);

  if (!data) {
    return (
      <section className="panel eco-panel">
        <h2 className="panel-title">铺户详录</h2>
        <p className="empty-hint">
          {targetId ? "暂无数据：没有找到这家商铺。" : "暂无数据：请在商铺名录里点一行。"}
        </p>
      </section>
    );
  }

  const stats: Array<{ label: string; value: string }> = [
    { label: UI_TERMS.businessState, value: OPERATING_STATE_LABELS[data.state] },
    { label: "在岗", value: formatNumber(data.presentStaff) + "/" + formatNumber(data.staff) },
    { label: "账上余额", value: formatMoney(data.accountBalance) },
    { label: "累计流水", value: formatMoney(data.revenue) },
    { label: "售出件数", value: formatNumber(data.unitsSold) },
    { label: "在售货样", value: formatNumber(data.offerCount) },
  ];
  return (
    <section className="panel eco-panel">
      <h2 className="panel-title">{data.name}</h2>
      <p className="panel-note">
        {data.tradeLabel} · 店面 {data.buildingId} · 店主 {formatNumber(data.ownerCount)} 人 · 雇工{" "}
        {formatNumber(data.staffCount)} 人
      </p>
      <p className="panel-note" title={data.hoursTitle}>营业时段 {data.hours}</p>
      <div className="stat-grid">
        {stats.map((stat) => (
          <div key={stat.label}>
            <b>{stat.value}</b>
            <span>{stat.label}</span>
          </div>
        ))}
      </div>
      <h3 className="panel-subtitle">在售货品</h3>
      {data.offers.length === 0 ? (
        <p className="empty-hint">暂无数据：柜台还没上货。</p>
      ) : (
        <div className="eco-scroll">
          <table className="transport-table eco-table">
            <thead>
              <tr><th>货品</th><th>售价</th><th>可售</th><th>上架</th></tr>
            </thead>
            <tbody>
              {data.offers.map((offer) => (
                <tr key={offer.id}>
                  <td>{offer.name}</td>
                  <td>{formatNumber(offer.unitPrice)} 文</td>
                  <td>{formatNumber(offer.available)} {offer.unit}</td>
                  <td>
                    <span className={offer.active ? "eco-tag eco-tag--open" : "eco-tag eco-tag--closed"}>{offer.active ? "在售" : "收起"}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h3 className="panel-subtitle">进货规矩</h3>
      {data.restock.length === 0 ? (
        <p className="empty-hint">暂无数据</p>
      ) : (
        <ul className="eco-rule-list">
          {data.restock.map((rule) => (
            <li key={rule.goodsId}>
              {rule.name} · 目标 {formatNumber(rule.target)} {rule.unit} · 安全线 {formatNumber(rule.safety)}{" "}
              {rule.unit} · 现存{" "}
              <span className={rule.stock < rule.safety ? "eco-warn" : undefined}>
                {formatNumber(rule.stock)} {rule.unit}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="panel-note">点商铺名录中的任意一行可切换查看。</p>
    </section>
  );
}
