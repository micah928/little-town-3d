import { useState } from "react";
import { formatClockTime } from "../../simulation/clock/clock-types";
import type { EconomyBusinessRow } from "../../simulation/economy/economy-types";
import type { ProductionOrder } from "../../simulation/economy/production/production-types";
import type { TownSimulation } from "../../simulation/initialize-town-simulation";
import { useSimulationStore } from "../../render/store/useSimulationStore";
import { useTownStore } from "../../render/store/useTownStore";
import { formatClock, formatMoney, formatNumber, shortId } from "../economy/economy-format";
import { useEconomyUiStore } from "../stores/economy-ui-store";

type SceneKey = "cloth" | "teahouse" | "restaurant" | "carpenter" | "pharmacy" | "transport";

const SCENES: Array<{ key: SceneKey; label: string; hint: string }> = [
  { key: "cloth", label: "甲 布庄进货", hint: "布庄账上第一次多出钱的那一分钟" },
  { key: "teahouse", label: "乙 茶坊", hint: "茶坊开张做头一单" },
  { key: "restaurant", label: "丙 酒楼", hint: "酒楼坐满客，账上动钱" },
  { key: "carpenter", label: "丁 木作", hint: "木作开炉做一件活" },
  { key: "pharmacy", label: "戊 药铺", hint: "药铺卖出第一副药" },
  { key: "transport", label: "己 水陆联运", hint: "水路来货卸进城里" },
];

/** One scene never scans more than a full day of simulation minutes. */
const MAX_STEPS = 1440;

const SHOP_TRADES: Partial<Record<SceneKey, EconomyBusinessRow["trade"]>> = {
  cloth: "cloth-shop",
  teahouse: "teahouse",
  restaurant: "restaurant",
  pharmacy: "pharmacy",
};

interface ShopHit {
  row: EconomyBusinessRow;
  openingRevenue: number;
  transactionId: string;
}

interface ProductionHit {
  order: ProductionOrder;
  businessId: string;
}

interface TransportHit {
  id: string;
  buyer: string;
  seller: string;
  receivedAt: number;
}

function buildingPoint(sim: TownSimulation, buildingId: string): { x: number; z: number } | null {
  const building = sim.town.buildings.find((entry) => entry.id === buildingId);
  if (!building) return null;
  return { x: building.position.x, z: building.position.z };
}

/** Steps one minute at a time until a shop of `trade` takes in money. */
function scanShop(sim: TownSimulation, trade: EconomyBusinessRow["trade"], steps: number): ShopHit | null {
  // Cumulative takings, not the till: a shop that restocks mid-morning can end the day with less cash in hand.
  const opening = new Map<string, number>();
  for (const row of sim.engine.economyBusinesses()) {
    if (row.trade === trade) opening.set(row.id, row.revenue);
  }
  if (opening.size === 0) return null;
  for (let step = 1; step <= steps; step += 1) {
    sim.engine.fastForward(1);
    const richer = sim.engine
      .economyBusinesses()
      .filter((row) => row.trade === trade && row.revenue > (opening.get(row.id) ?? Number.POSITIVE_INFINITY));
    if (richer.length === 0) continue;
    const row = richer.find((entry) => entry.operatingState === "open") ?? richer[0];
    let latest: { id: string; timestamp: number } | null = null;
    for (const transaction of sim.economy.transactions.list(40)) {
      if (transaction.status !== "completed" || transaction.sellerId !== row.id) continue;
      if (!latest || transaction.timestamp > latest.timestamp) {
        latest = { id: transaction.id, timestamp: transaction.timestamp };
      }
    }
    return { row, openingRevenue: opening.get(row.id) ?? 0, transactionId: latest ? latest.id : "" };
  }
  return null;
}

function scanCarpenter(sim: TownSimulation, steps: number): ProductionHit | null {
  const workshops = new Set(
    sim.economy.businesses.filter((business) => business.trade === "carpenter").map((business) => business.id),
  );
  if (workshops.size === 0) return null;
  for (let step = 1; step <= steps; step += 1) {
    sim.engine.fastForward(1);
    const running = sim.economy.production.active().filter((order) => workshops.has(order.businessId));
    if (running.length === 0) continue;
    const order = running.find((entry) => entry.status === "processing") ?? running[0];
    return { order, businessId: order.businessId };
  }
  return null;
}

/** Watches for a purchase or supply order that turns "received" this minute. */
function scanTransport(sim: TownSimulation, steps: number): TransportHit | null {
  const seenOrders = new Set(
    sim.economy.procurement.list(40).filter((order) => order.status === "received").map((order) => order.id),
  );
  const seenSupply = new Set(
    sim.economy.externalSupply.list(40).filter((order) => order.status === "received").map((order) => order.id),
  );
  for (let step = 1; step <= steps; step += 1) {
    sim.engine.fastForward(1);
    const order = sim.economy.procurement
      .list(40)
      .find((entry) => entry.status === "received" && !seenOrders.has(entry.id));
    if (order) {
      return {
        id: order.id,
        buyer: order.buyerBusinessId,
        seller: order.supplierId,
        receivedAt: order.receivedAt ?? sim.engine.clock.totalMinutes,
      };
    }
    const supply = sim.economy.externalSupply
      .list(40)
      .find((entry) => entry.status === "received" && !seenSupply.has(entry.id));
    if (supply) {
      return {
        id: supply.id,
        buyer: supply.warehouseId,
        seller: "水路码头",
        receivedAt: supply.receivedAt ?? sim.engine.clock.totalMinutes,
      };
    }
  }
  return null;
}

export function EconomySceneControl() {
  const [note, setNote] = useState("选一个场景：模拟会一人一分钟往前推，停在事情发生的那一分钟。");

  const startScene = (key: SceneKey): void => {
    const store = useSimulationStore.getState();
    const sim = store.simulation;
    if (!sim) {
      setNote("模拟尚未就绪，稍后再点。");
      return;
    }
    const ui = useEconomyUiStore.getState();
    const town = useTownStore.getState();

    if (key === "carpenter") {
      const hit = scanCarpenter(sim, MAX_STEPS);
      if (!hit) {
        store.refresh();
        setNote("未找到木作开工的工单（已推进 " + MAX_STEPS + " 分钟）。");
        return;
      }
      const business = sim.economy.businessById(hit.businessId);
      const point = business ? buildingPoint(sim, business.buildingId) : null;
      if (point) town.focusOn(point, { distance: 38, height: 26, y: 6 });
      ui.selectBusiness(hit.businessId);
      ui.setPanel("businesses");
      store.setPaused(true);
      setNote(
        formatClockTime(sim.engine.time) +
          " 已暂停：木作「" +
          (business ? business.name : hit.businessId) +
          "」开工，工单 " +
          hit.order.id +
          "，出品 " +
          formatNumber(hit.order.outputQuantity) +
          " 件，起工 " +
          formatClock(hit.order.startedAt ?? sim.engine.clock.totalMinutes) +
          "。",
      );
      return;
    }

    if (key === "transport") {
      const hit = scanTransport(sim, MAX_STEPS);
      if (!hit) {
        store.refresh();
        setNote("未找到水陆来货到栈的采办单（已推进 " + MAX_STEPS + " 分钟）。");
        return;
      }
      const buyer = sim.economy.businessById(hit.buyer);
      const point = buyer ? buildingPoint(sim, buyer.buildingId) : null;
      if (point) town.focusOn(point, { distance: 46, height: 32, y: 6 });
      ui.setPanel("procurement");
      store.setPaused(true);
      setNote(
        formatClock(hit.receivedAt) +
          " 已暂停：水陆联运单 " +
          hit.id +
          " 到货，买方 " +
          shortId(hit.buyer) +
          "，卖方 " +
          shortId(hit.seller) +
          "。",
      );
      return;
    }

    const trade = SHOP_TRADES[key];
    const hit = trade ? scanShop(sim, trade, MAX_STEPS) : null;
    if (!hit) {
      store.refresh();
      setNote("未找到「" + key + "」场景的证据（已推进 " + MAX_STEPS + " 分钟）。");
      return;
    }
    const business = sim.economy.businessById(hit.row.id);
    const point = business ? buildingPoint(sim, business.buildingId) : null;
    if (point) town.focusOn(point, { distance: 40, height: 28, y: 6 });
    ui.selectBusiness(hit.row.id);
    ui.setPanel("businesses");
    store.setPaused(true);
    setNote(
      formatClockTime(sim.engine.time) +
        " 已暂停：" +
        hit.row.name +
        " 累计流水由 " +
        formatMoney(hit.openingRevenue) +
        " 增至 " +
        formatMoney(hit.row.revenue) +
        (hit.transactionId ? "，成交单 " + hit.transactionId : "，未见成交单") +
        "。",
    );
  };

  return (
    <div className="panel eco-panel">
      <h2 className="panel-title">市廛校验</h2>
      <div className="action-stack">
        {SCENES.map((scene) => (
          <button key={scene.key} type="button" className="action-btn" onClick={() => startScene(scene.key)}>
            {scene.label} · {scene.hint}
          </button>
        ))}
      </div>
      <p className="panel-note">{note}</p>
    </div>
  );
}