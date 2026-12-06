import { useSimulationStore } from "../../render/store/useSimulationStore";
import type { EconomyBusiness } from "../../simulation/economy/business/business-types";
import { formatMoney, formatNumber, goodsName, percent, percentLabel, useEconomyPoll } from "./economy-format";
import { UI_TERMS } from "../labels/bianjing-labels";

interface PartView {
  name: string;
  units: number;
}

interface WarehouseCardView {
  id: string;
  name: string;
  balance: number;
  units: number;
  capacity: number;
  parts: PartView[];
}

interface WarehouseData {
  cards: WarehouseCardView[];
  supply: { ordered: number; received: number; open: number; spend: number } | null;
}

function readWarehouses(): WarehouseData | null {
  const sim = useSimulationStore.getState().simulation;
  if (!sim) return null;
  const rows = sim.engine.economyBusinesses();
  const warehouses: EconomyBusiness[] = sim.economy.businesses.filter((business) => business.trade === "warehouse");
  const cards = warehouses.map((business) => {
    const row = rows.find((entry) => entry.id === business.id) ?? null;
    const snapshot = sim.economy.inventories.snapshot(business.inventoryId);
    const items = snapshot ? snapshot.items.slice() : [];
    items.sort((left, right) => right.quantity - left.quantity);
    const parts: PartView[] = items.slice(0, 6).map((item) => ({
      name: goodsName(sim, item.goodsId),
      units: item.quantity,
    }));
    return {
      id: business.id,
      name: business.name,
      balance: row ? row.accountBalance : 0,
      units: row ? row.stockUnits : snapshot ? snapshot.units : 0,
      capacity: snapshot ? snapshot.capacityUnits : 0,
      parts,
    };
  });
  const summary = sim.engine.economySummary();
  return { cards, supply: summary ? summary.supply : null };
}

function warehouseKey(data: WarehouseData | null): string {
  if (!data) return "none";
  const part = (): string =>
    data.cards
      .map((card) => card.id + card.balance + card.units + card.parts.map((entry) => entry.units).join("."))
      .join("|");
  const supply = data.supply ? [data.supply.ordered, data.supply.received, data.supply.open, data.supply.spend].join(",") : "";
  return part() + ":" + supply;
}

export function WarehousePanel() {
  const data = useEconomyPoll(readWarehouses, warehouseKey);

  if (!data || data.cards.length === 0) {
    return (
      <section className="panel eco-panel">
        <h2 className="panel-title">货栈</h2>
        <p className="empty-hint">暂无数据：城中还没有货栈。</p>
      </section>
    );
  }

  return (
    <section className="panel eco-panel">
      <h2 className="panel-title">货栈</h2>
      <p className="panel-note">共 {formatNumber(data.cards.length)} 处货栈 · 兼管水陆来货</p>
      {data.cards.map((card) => {
        const ratio = percent(card.units, card.capacity);
        return (
          <div className="transport-card" key={card.id}>
            <div className="transport-card-head">
              <strong>{card.name}</strong>
              <span className="transport-sub">
                {UI_TERMS.shopStock} {formatNumber(card.units)} / {formatNumber(card.capacity)} 件
              </span>
            </div>
            <div className="transport-chips">
              <span>账上 {formatMoney(card.balance)}</span>
              <span>装满 {percentLabel(ratio)}</span>
              <span>货色 {formatNumber(card.parts.length)} 种</span>
            </div>
            <span className="eco-bar eco-bar--wide">
              <span
                className={ratio >= 80 ? "eco-bar-fill eco-bar-fill--full" : "eco-bar-fill"}
                style={{ width: percentLabel(ratio) }}
              />
            </span>
            {card.parts.length === 0 ? (
              <p className="empty-hint">暂无数据：货栈空着。</p>
            ) : (
              <ul className="eco-rule-list">
                {card.parts.map((part) => (
                  <li key={part.name}>
                    {part.name} · {formatNumber(part.units)} 件
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
      <h3 className="panel-subtitle">外来货源小计</h3>
      {data.supply ? (
        <p className="panel-note">
          已订 {formatNumber(data.supply.ordered)} 单 · 已到 {formatNumber(data.supply.received)} 单 · 在办{" "}
          {formatNumber(data.supply.open)} 单 · 货款 {formatMoney(data.supply.spend)}
        </p>
      ) : (
        <p className="empty-hint">暂无数据</p>
      )}
    </section>
  );
}
