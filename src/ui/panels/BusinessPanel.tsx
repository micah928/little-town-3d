import { useSimulationStore } from "../../render/store/useSimulationStore";
import { formatMinuteOfDay } from "../../simulation/clock/clock-types";
import type { BusinessOperatingState } from "../../simulation/economy/business/business-types";
import type { EconomyBusinessRow, EconomySummary } from "../../simulation/economy/economy-types";
import {
  OPERATING_STATE_LABELS,
  formatMoney,
  formatNumber,
  percentLabel,
  useEconomyPoll,
} from "../economy/economy-format";
import { focusBuilding } from "../stores/resident-ui-store";
import { shichenForMinute } from "../time/shichen";
import { LazyDetails } from "./LazyDetails";

export const BUSINESS_PANEL_TITLE = "铺户经营";

/** What 任务书 4.3 asks for that the economy layer does not record. */
export const MISSING_BUSINESS_DATA: readonly string[] = [
  "时间序列趋势（只有累计成交与营收，没有按日或按时的历史窗口）",
  "逐时客流曲线（客流只有当下的在途意向）",
  "货架陈列与商品上下架时刻",
  "毛利与成本（只有账户余额与累计营收）",
  "补货到货时刻（只有订单状态 approved / dispatched）",
];

export const BUSINESS_STATUS_ORDER: Record<string, number> = {
  open: 0,
  preparing: 1,
  out_of_stock: 2,
  closing: 3,
  paused: 4,
  closed: 5,
};

export type BusinessGlyphKind = "shop" | "ledger" | "people" | "coin";

export interface BusinessMetric {
  label: string;
  value: string;
  unit: string;
  state: string;
  glyph: BusinessGlyphKind;
}

export interface BusinessMetricSource {
  total: number;
  openCount: number;
  listedOpen: number;
  onDutyTotal: number;
  staffTotal: number;
  completed: number;
  revenue: number;
  unitsSold: number;
}

/** Four big numbers: on-duty shops, registered shops, hands present, completed sales. */
export function buildBusinessMetrics(source: BusinessMetricSource): BusinessMetric[] {
  return [
    {
      label: "在岗营业",
      value: String(source.openCount),
      unit: "家",
      state: `挂牌营业时间内的有 ${source.listedOpen} 家`,
      glyph: "shop",
    },
    {
      label: "在册铺户",
      value: String(source.total),
      unit: "家",
      state: `未在岗 ${source.total - source.openCount} 家`,
      glyph: "ledger",
    },
    {
      label: "在岗人手",
      value: String(source.onDutyTotal),
      unit: "人",
      state: `编制 ${source.staffTotal} 人 · ${percentLabel(source.staffTotal > 0 ? (source.onDutyTotal / source.staffTotal) * 100 : 0)} 在岗`,
      glyph: "people",
    },
    {
      label: "累计成交",
      value: String(source.completed),
      unit: "笔",
      state: `营收 ${formatMoney(source.revenue)} · 售出 ${formatNumber(source.unitsSold)} 件`,
      glyph: "coin",
    },
  ];
}

export interface BusinessRowSource {
  id: string;
  name: string;
  buildingId: string;
  state: string;
  statusLabel: string;
  onDuty: number;
  staff: number;
  openMinute: number;
  closeMinute: number;
}

export interface BusinessRowView extends BusinessRowSource {
  stateLabel: string;
}

const stateLabelOf = (state: string, fallback: string): string =>
  OPERATING_STATE_LABELS[state as BusinessOperatingState] ?? fallback;

/** On-duty shops first, then by name: the directory keeps its shipped order. */
export function sortBusinessRows(rows: readonly BusinessRowSource[]): BusinessRowView[] {
  return rows
    .map((row) => ({ ...row, stateLabel: stateLabelOf(row.state, row.statusLabel) }))
    .sort(
      (a, b) =>
        (BUSINESS_STATUS_ORDER[a.state] ?? 9) - (BUSINESS_STATUS_ORDER[b.state] ?? 9) ||
        a.name.localeCompare(b.name, "zh-Hans-CN"),
    );
}

export interface RestockRuleSource {
  goodsId: string;
  targetStock: number;
  safetyStock: number;
}

export interface RestockGap {
  goodsLabel: string;
  available: number;
  safety: number;
  target: number;
  below: boolean;
}

export interface PortfolioSource {
  id: string;
  name: string;
  tradeLabel: string;
  productIds: readonly string[];
  stockUnits: number;
  unitsSold: number;
  revenue: number;
  accountBalance: number;
  restockRules: readonly RestockRuleSource[];
  openOrders: number;
  goodsLabelOf: (goodsId: string) => string;
  availableOf: (goodsId: string) => number;
}

export interface PortfolioRow {
  id: string;
  name: string;
  tradeLabel: string;
  goods: string[];
  stockUnits: number;
  unitsSold: number;
  revenue: number;
  accountBalance: number;
  openOrders: number;
  rules: RestockGap[];
}

/** One ledger row per shop: goods, stock, sales, cash and the restock gap of every rule. */
export function buildPortfolioRows(sources: readonly PortfolioSource[]): PortfolioRow[] {
  return sources.map((source) => ({
    id: source.id,
    name: source.name,
    tradeLabel: source.tradeLabel,
    goods: source.productIds.map((goodsId) => source.goodsLabelOf(goodsId)),
    stockUnits: source.stockUnits,
    unitsSold: source.unitsSold,
    revenue: source.revenue,
    accountBalance: source.accountBalance,
    openOrders: source.openOrders,
    rules: source.restockRules.map((rule) => {
      const available = source.availableOf(rule.goodsId);
      return {
        goodsLabel: source.goodsLabelOf(rule.goodsId),
        available,
        safety: rule.safetyStock,
        target: rule.targetStock,
        below: available < rule.safetyStock,
      };
    }),
  }));
}

export interface GoodsGap {
  goodsLabel: string;
  shops: number;
  shortfall: number;
}

/** Restock shortfall per goods, biggest hole first: what the town is actually short of. */
export function buildRestockGoodsGaps(rows: readonly PortfolioRow[]): GoodsGap[] {
  const gaps = new Map<string, GoodsGap>();
  for (const row of rows) {
    for (const rule of row.rules) {
      const deficit = Math.max(0, rule.safety - rule.available);
      if (deficit === 0) continue;
      const entry = gaps.get(rule.goodsLabel) ?? { goodsLabel: rule.goodsLabel, shops: 0, shortfall: 0 };
      entry.shops += 1;
      entry.shortfall += deficit;
      gaps.set(rule.goodsLabel, entry);
    }
  }
  return [...gaps.values()].sort(
    (a, b) => b.shortfall - a.shortfall || a.goodsLabel.localeCompare(b.goodsLabel, "zh-Hans-CN"),
  );
}

export function countRestockGaps(rows: readonly PortfolioRow[]): number {
  return rows.reduce((sum, row) => sum + row.rules.filter((rule) => rule.below).length, 0);
}

export function countRestockRules(rows: readonly PortfolioRow[]): number {
  return rows.reduce((sum, row) => sum + row.rules.length, 0);
}

export function countShopsWithCustomers(customers: readonly { businessId: string }[]): number {
  return new Set(customers.map((customer) => customer.businessId)).size;
}

export interface TradeTally {
  tradeLabel: string;
  shops: number;
  open: number;
}

/** 商铺类型 with counts: the biggest trade first, then by name. */
export function buildTradeTally(rows: readonly { tradeLabel: string; state: string }[]): TradeTally[] {
  const tally = new Map<string, TradeTally>();
  for (const row of rows) {
    const entry = tally.get(row.tradeLabel) ?? { tradeLabel: row.tradeLabel, shops: 0, open: 0 };
    entry.shops += 1;
    if (row.state === "open") entry.open += 1;
    tally.set(row.tradeLabel, entry);
  }
  return [...tally.values()].sort(
    (a, b) => b.shops - a.shops || a.tradeLabel.localeCompare(b.tradeLabel, "zh-Hans-CN"),
  );
}

const GLYPHS: Record<BusinessGlyphKind, string> = {
  shop: "M4 9h16l-1.5 3H5.5L4 9ZM5.5 12v8h13v-8M9.5 20v-5h5v5",
  ledger: "M5 4h11l3 3v13H5V4M8 8h6M8 12h8M8 16h5",
  people: "M12 4a3 3 0 1 0 0 6a3 3 0 0 0 0-6M5 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2",
  coin: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M9 10h6M9 14h6M12 7v10",
};

function MetricGlyph({ kind }: { kind: BusinessGlyphKind }) {
  return (
    <svg className="pp-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={GLYPHS[kind]} />
    </svg>
  );
}

interface PanelData {
  summary: EconomySummary;
  rows: EconomyBusinessRow[];
  portfolio: PortfolioRow[];
  customers: number;
  shopsWithCustomers: number;
  orders: number;
  crafts: number;
}

function readPanel(): PanelData | undefined {
  const sim = useSimulationStore.getState().simulation;
  if (!sim) return undefined;
  const economy = sim.economy;
  const summary = economy.summary();
  const rows = economy.businessRows();
  const orders = economy
    .procurement.open()
    .filter((order) => order.status === "approved" || order.status === "dispatched");
  const ordersByBusiness = new Map<string, number>();
  for (const order of orders) {
    ordersByBusiness.set(order.buyerBusinessId, (ordersByBusiness.get(order.buyerBusinessId) ?? 0) + 1);
  }
  const customers = economy
    .shopping.list(120)
    .filter((intent) => intent.status === "created" || intent.status === "travelling");
  const portfolio = buildPortfolioRows(
    rows.map((row) => {
      const business = economy.businessById(row.id);
      return {
        id: row.id,
        name: row.name,
        tradeLabel: row.tradeLabel,
        productIds: business?.productIds ?? [],
        stockUnits: row.stockUnits,
        unitsSold: row.unitsSold,
        revenue: row.revenue,
        accountBalance: row.accountBalance,
        restockRules: business?.restockRules ?? [],
        openOrders: ordersByBusiness.get(row.id) ?? 0,
        goodsLabelOf: (goodsId: string) => economy.catalog.get(goodsId)?.name ?? goodsId,
        availableOf: (goodsId: string) =>
          business ? economy.inventories.availableOf(business.inventoryId, goodsId) : 0,
      };
    }),
  );
  return {
    summary,
    rows,
    portfolio,
    customers: customers.length,
    shopsWithCustomers: countShopsWithCustomers(customers.map((intent) => ({ businessId: intent.businessId ?? "" }))),
    orders: orders.length,
    crafts: economy.production.active().length,
  };
}

function panelSignature(data: PanelData | undefined): string {
  if (!data) return "none";
  const states = data.rows.map((row) => row.id + row.operatingState).join("|");
  const { summary } = data;
  return [
    states,
    summary.transactions.completed,
    summary.stockUnits,
    summary.outOfStockBusinesses,
    data.customers,
    data.orders,
    data.crafts,
    countRestockGaps(data.portfolio),
  ].join("~");
}

const watchAt = (minute: number): string => shichenForMinute(minute).primaryLabel;

/**
 * Shops with opening status and staffing. The state shown here is the economy
 * layer on-duty reading, the same one the shop directory counts, so the two
 * panels cannot disagree; the posted-hours count is kept beside it.
 */
export function BusinessPanel() {
  const businessStats = useSimulationStore((s) => s.snapshot?.businessStats);
  const data = useEconomyPoll(readPanel, panelSignature);

  if (!businessStats) {
    return (
      <section className="panel pp-panel pp-panel--business" data-pp-frame="record" aria-label={BUSINESS_PANEL_TITLE}>
        <h2 className="panel-title">{BUSINESS_PANEL_TITLE}</h2>
        <p className="pp-empty">模拟准备中…</p>
      </section>
    );
  }
  if (businessStats.length === 0) {
    return (
      <section className="panel pp-panel pp-panel--business" data-pp-frame="record" aria-label={BUSINESS_PANEL_TITLE}>
        <h2 className="panel-title">{BUSINESS_PANEL_TITLE}</h2>
        <p className="pp-empty">本镇暂无商铺</p>
      </section>
    );
  }

  const states = new Map((data?.rows ?? []).map((row) => [row.id, row.operatingState] as const));
  const sorted = sortBusinessRows(
    businessStats.map((stat) => ({
      id: stat.id,
      name: stat.name,
      buildingId: stat.buildingId,
      state: states.get(stat.id) ?? stat.status,
      statusLabel: stat.statusLabel,
      onDuty: stat.onDutyCount,
      staff: stat.staffCount,
      openMinute: stat.openMinute,
      closeMinute: stat.closeMinute,
    })),
  );
  const openCount = sorted.filter((row) => row.state === "open").length;
  const listedOpen = businessStats.filter((stat) => stat.status === "open").length;
  const onDutyTotal = sorted.reduce((sum, row) => sum + row.onDuty, 0);
  const staffTotal = sorted.reduce((sum, row) => sum + row.staff, 0);
  const summary = data?.summary;
  const portfolio = data?.portfolio ?? [];
  const gaps = countRestockGaps(portfolio);
  const goodsGaps = buildRestockGoodsGaps(portfolio);
  const shortfall = goodsGaps.reduce((sum, gap) => sum + gap.shortfall, 0);
  const rules = countRestockRules(portfolio);
  const tradeTally = buildTradeTally(
    (data?.rows ?? []).map((row) => ({ tradeLabel: row.tradeLabel, state: row.operatingState })),
  );

  return (
    <section className="panel pp-panel pp-panel--business" data-pp-frame="record" aria-label={BUSINESS_PANEL_TITLE}>
      <h2 className="panel-title">{BUSINESS_PANEL_TITLE}</h2>
      <p className="pp-subtitle">
        {openCount} / {businessStats.length} 家在岗营业 · 挂牌营业 {listedOpen} 家 · 点商铺定位
      </p>

      <dl className="pp-metrics">
        {buildBusinessMetrics({
          total: businessStats.length,
          openCount,
          listedOpen,
          onDutyTotal,
          staffTotal,
          completed: summary?.transactions.completed ?? 0,
          revenue: summary?.transactions.revenue ?? 0,
          unitsSold: summary?.transactions.unitsSold ?? 0,
        }).map((metric) => (
          <div key={metric.label}>
            <dt>
              <MetricGlyph kind={metric.glyph} />
              {metric.label}
            </dt>
            <dd>
              <b>{metric.value}</b>
              {metric.unit ? <span className="pp-unit">{metric.unit}</span> : null}
              <span className="pp-state">{metric.state}</span>
            </dd>
          </div>
        ))}
      </dl>

      <section className="pp-module">
        <div className="pp-module-head">
          <h3>经营</h3>
          <span>{tradeTally.length} 类 · {sorted.length} 家</span>
        </div>
        <dl className="pp-rows">
          {tradeTally.map((entry) => (
            <div key={entry.tradeLabel}>
              <dt>{entry.tradeLabel}</dt>
              <dd>{entry.shops} 家 · 在岗 {entry.open} 家</dd>
            </div>
          ))}
        </dl>
        <p className="pp-footnote">逐铺状态、在岗人数与挂牌时辰见「铺户名录」。</p>
      </section>

      <section className="pp-module">
        <div className="pp-module-head">
          <h3>在岗与客流</h3>
          <span>{onDutyTotal} / {staffTotal} 人在岗</span>
        </div>
        <dl className="pp-rows">
          <div>
            <dt>在岗人手</dt>
            <dd>
              {onDutyTotal} / {staffTotal} 人 · {percentLabel(staffTotal > 0 ? (onDutyTotal / staffTotal) * 100 : 0)}
            </dd>
          </div>
          <div>
            <dt>在途客流</dt>
            <dd>{data ? `${data.customers} 位` : "—"}（created / travelling 意向）</dd>
          </div>
          <div>
            <dt>有客铺户</dt>
            <dd>{data ? `${data.shopsWithCustomers} 家` : "—"}</dd>
          </div>
        </dl>
        <p className="pp-footnote">
          客流按在途购物意向计（created / travelling），不是已成交易；成交易见上方「累计成交」。
        </p>
      </section>

      <section className="pp-module">
        <div className="pp-module-head">
          <h3>存货与补货</h3>
          <span>{gaps} / {rules} 项低于安全线</span>
        </div>
        <dl className="pp-rows">
          <div>
            <dt>在库</dt>
            <dd>
              {summary ? `${formatNumber(summary.stockUnits)} 件 · 货值 ${formatMoney(summary.stockValue)}` : "—"}
            </dd>
          </div>
          <div>
            <dt>缺货铺户</dt>
            <dd>{summary ? `${summary.outOfStockBusinesses} 家` : "—"}</dd>
          </div>
          <div>
            <dt>补货在途</dt>
            <dd>{data ? `${data.orders} 单（approved / dispatched）` : "—"}</dd>
          </div>
          <div>
            <dt>在制产出</dt>
            <dd>{data ? `${data.crafts} 单` : "—"}</dd>
          </div>
        </dl>
      </section>

      <LazyDetails
        className="pp-details"
        summary={
          <>
            铺户名录<span className="pp-detail-count">{sorted.length} 家</span>
          </>
        }
      >
        <div className="pp-shops">
          {sorted.map((row) => (
            <button
              key={row.id}
              type="button"
              className="pp-shop"
              onClick={() => focusBuilding(row.buildingId)}
              title="在场景中定位该商铺"
            >
              <span className={"pp-dot " + row.state} aria-hidden="true" />
              <span className="pp-shop-body">
                <span className="pp-shop-name">{row.name}</span>
                <span className="pp-shop-meta">
                  {row.stateLabel} · 在岗 {row.onDuty}/{row.staff} · 
                  <span title={`${formatMinuteOfDay(row.openMinute)}–${formatMinuteOfDay(row.closeMinute)}`}>
                    挂牌 {watchAt(row.openMinute)} 至 {watchAt(row.closeMinute)}
                  </span>
                </span>
              </span>
            </button>
          ))}
        </div>
      </LazyDetails>

      <LazyDetails
        className="pp-details"
        summary={
          <>
            铺户细目<span className="pp-detail-count">{portfolio.length} 家</span>
          </>
        }
      >
        <div className="pp-ledger">
          {portfolio.map((row) => (
            <div className="pp-ledger-row" key={row.id}>
              <span className="pp-ledger-name">{row.name} · {row.tradeLabel}</span>
              <span className="pp-ledger-meta">
                商品 {row.goods.length > 0 ? row.goods.join(" · ") : "未记录"}
              </span>
              <span className="pp-ledger-meta">
                存货 {formatNumber(row.stockUnits)} 件 · 累计售出 {formatNumber(row.unitsSold)} 件
              </span>
              <span className="pp-ledger-meta">
                营收 {formatMoney(row.revenue)} · 账户余额 {formatMoney(row.accountBalance)}
              </span>
              <span className="pp-ledger-meta">
                在途补货 {row.openOrders} 单 · 补货规则 {row.rules.length > 0 ? row.rules.length + " 条" : "未记录"}
              </span>
            </div>
          ))}
        </div>
      </LazyDetails>

      <LazyDetails
        className="pp-details"
        summary={
          <>
            补货细目
            <span className="pp-detail-count">
              {goodsGaps.length} 种货品 · 共缺 {shortfall} 件
            </span>
          </>
        }
      >
        <div className="pp-ledger">
          {goodsGaps.length === 0 ? (
            <span className="pp-ledger-meta">当下没有低于安全线的补货规则。</span>
          ) : (
            goodsGaps.map((gap) => (
              <div className="pp-ledger-row" key={gap.goodsLabel}>
                <span className="pp-ledger-name">{gap.goodsLabel}</span>
                <span className="pp-ledger-meta">
                  {gap.shops} 家低于安全线 · 合计缺 {gap.shortfall} 件
                </span>
              </div>
            ))
          )}
        </div>
        <p className="pp-footnote">
          共 {rules} 条补货规则，其中 {gaps} 条低于安全线（现量 &lt; 安全存量）；其余已达标，未列出。
        </p>
      </LazyDetails>

      <LazyDetails
        className="pp-details"
        summary={
          <>
            任务书要求、数据未记录<span className="pp-detail-count">{MISSING_BUSINESS_DATA.length} 项</span>
          </>
        }
      >
        <ul className="pp-missing">
          {MISSING_BUSINESS_DATA.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </LazyDetails>
    </section>
  );
}

