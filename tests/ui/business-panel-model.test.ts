import { describe, expect, it } from "vitest";
import {
  BUSINESS_PANEL_TITLE,
  BUSINESS_STATUS_ORDER,
  MISSING_BUSINESS_DATA,
  buildBusinessMetrics,
  buildPortfolioRows,
  buildRestockGoodsGaps,
  buildTradeTally,
  countRestockGaps,
  countRestockRules,
  countShopsWithCustomers,
  sortBusinessRows,
  type PortfolioSource,
} from "../../src/ui/panels/BusinessPanel";

const METRIC_SOURCE = {
  total: 81,
  openCount: 12,
  listedOpen: 30,
  onDutyTotal: 158,
  staffTotal: 251,
  completed: 13,
  revenue: 221,
  unitsSold: 13,
};

describe("buildBusinessMetrics", () => {
  it("reports on-duty shops, not the posted opening hours", () => {
    const metrics = buildBusinessMetrics(METRIC_SOURCE);
    expect(metrics).toHaveLength(4);
    expect(metrics.map((metric) => metric.label)).toEqual(["在岗营业", "在册铺户", "在岗人手", "累计成交"]);
    expect(metrics[0].value).toBe("12");
    expect(metrics[0].state).toBe("挂牌营业时间内的有 30 家");
    expect(metrics[1].value).toBe("81");
    expect(metrics[1].state).toBe("未在岗 69 家");
    expect(metrics[2].state).toBe("编制 251 人 · 63% 在岗");
    expect(metrics[3].value).toBe("13");
  });

  it("survives an empty town without dividing by zero", () => {
    const metrics = buildBusinessMetrics({
      total: 0, openCount: 0, listedOpen: 0, onDutyTotal: 0, staffTotal: 0, completed: 0, revenue: 0, unitsSold: 0,
    });
    expect(metrics[2].state).toBe("编制 0 人 · 0% 在岗");
    expect(metrics[1].state).toBe("未在岗 0 家");
  });
});

const row = (id: string, name: string, state: string) => ({
  id,
  name,
  buildingId: "bldg-" + id,
  state,
  statusLabel: "打烊",
  onDuty: 0,
  staff: 3,
  openMinute: 360,
  closeMinute: 1200,
});

describe("sortBusinessRows", () => {
  it("puts on-duty shops first, then sorts by Chinese name", () => {
    const sorted = sortBusinessRows([
      row("1", "丙号布庄", "closed"),
      row("2", "乙号茶坊", "open"),
      row("3", "甲号食店", "preparing"),
      row("4", "丁号药铺", "open"),
    ]);
    expect(sorted.map((item) => item.id)).toEqual(["4", "2", "3", "1"]);
    expect(sorted[0].stateLabel).toBe("营业中");
    expect(sorted[3].stateLabel).toBe("打烊");
  });

  it("keeps an unknown state last and falls back to the snapshot label", () => {
    const sorted = sortBusinessRows([row("1", "甲", "not-a-state"), row("2", "乙", "closed")]);
    expect(sorted.map((item) => item.id)).toEqual(["2", "1"]);
    expect(sorted[1].stateLabel).toBe("打烊");
  });
});

const GOODS: Record<string, string> = { tea: "茶饼", rice: "粳米", silk: "绢帛" };
const AVAILABLE: Record<string, number> = { tea: 2, rice: 40, silk: 0 };

const portfolioSource = (overrides: Partial<PortfolioSource> = {}): PortfolioSource => ({
  id: "biz-1",
  name: "张家食店",
  tradeLabel: "食店",
  productIds: ["tea", "rice"],
  stockUnits: 42,
  unitsSold: 7,
  revenue: 210,
  accountBalance: 5000,
  restockRules: [
    { goodsId: "tea", targetStock: 30, safetyStock: 8 },
    { goodsId: "rice", targetStock: 60, safetyStock: 20 },
    { goodsId: "silk", targetStock: 10, safetyStock: 4 },
  ],
  openOrders: 2,
  goodsLabelOf: (goodsId) => GOODS[goodsId] ?? goodsId,
  availableOf: (goodsId) => AVAILABLE[goodsId] ?? 0,
  ...overrides,
});

describe("buildPortfolioRows", () => {
  it("keeps every shop data point and flags the rules under the safety line", () => {
    const [shop] = buildPortfolioRows([portfolioSource()]);
    expect(shop.goods).toEqual(["茶饼", "粳米"]);
    expect(shop.stockUnits).toBe(42);
    expect(shop.unitsSold).toBe(7);
    expect(shop.revenue).toBe(210);
    expect(shop.accountBalance).toBe(5000);
    expect(shop.openOrders).toBe(2);
    expect(shop.rules.map((rule) => rule.below)).toEqual([true, false, true]);
    expect(shop.rules[0]).toEqual({ goodsLabel: "茶饼", available: 2, safety: 8, target: 30, below: true });
  });

  it("counts rules and gaps across the town", () => {
    const rows = buildPortfolioRows([portfolioSource(), portfolioSource({ id: "biz-2", restockRules: [] })]);
    expect(countRestockRules(rows)).toBe(3);
    expect(countRestockGaps(rows)).toBe(2);
  });
});

describe("buildRestockGoodsGaps", () => {
  it("aggregates the shortfall per goods, biggest hole first", () => {
    const rows = buildPortfolioRows([portfolioSource(), portfolioSource({ id: "biz-2" })]);
    const gaps = buildRestockGoodsGaps(rows);
    expect(gaps.map((gap) => gap.goodsLabel)).toEqual(["茶饼", "绢帛"]);
    expect(gaps[0]).toEqual({ goodsLabel: "茶饼", shops: 2, shortfall: 12 });
    expect(gaps[1].shortfall).toBe(8);
  });

  it("lists nothing when every rule is above its safety stock", () => {
    const rows = buildPortfolioRows([portfolioSource({ restockRules: [{ goodsId: "rice", targetStock: 60, safetyStock: 20 }] })]);
    expect(buildRestockGoodsGaps(rows)).toEqual([]);
  });
});

describe("trade tally and customers", () => {
  it("counts shops and on-duty shops per trade", () => {
    const tally = buildTradeTally([
      { tradeLabel: "食店", state: "open" },
      { tradeLabel: "食店", state: "closed" },
      { tradeLabel: "茶坊", state: "open" },
    ]);
    expect(tally).toEqual([
      { tradeLabel: "食店", shops: 2, open: 1 },
      { tradeLabel: "茶坊", shops: 1, open: 1 },
    ]);
  });

  it("counts distinct shops with customers in transit", () => {
    expect(countShopsWithCustomers([{ businessId: "a" }, { businessId: "a" }, { businessId: "b" }])).toBe(2);
    expect(countShopsWithCustomers([])).toBe(0);
  });
});

describe("panel contract", () => {
  it("names the panel, keeps the shipped status order and lists the missing task-book data", () => {
    expect(BUSINESS_PANEL_TITLE).toBe("铺户经营");
    expect(BUSINESS_STATUS_ORDER.open).toBeLessThan(BUSINESS_STATUS_ORDER.closed);
    expect(MISSING_BUSINESS_DATA.join(" ")).toContain("趋势");
    expect(MISSING_BUSINESS_DATA.length).toBeGreaterThanOrEqual(4);
  });
});
