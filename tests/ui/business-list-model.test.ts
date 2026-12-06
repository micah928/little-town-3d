import { describe, expect, it } from "vitest";
import {
  BUSINESS_STATE_FILTERS,
  filterBusinesses,
  groupBusinesses,
} from "../../src/ui/economy/business-list-model";
import type { EconomyBusinessRow } from "../../src/simulation/economy/economy-types";

function row(id: string, name: string, tradeLabel: string, state: EconomyBusinessRow["operatingState"]): EconomyBusinessRow {
  return {
    id,
    name,
    trade: "grocery",
    tradeLabel,
    buildingId: "bldg-" + id,
    operatingState: state,
    staff: 2,
    presentStaff: 1,
    stockUnits: 10,
    accountBalance: 500,
    revenue: 120,
    unitsSold: 4,
    offerCount: 3,
  };
}

const rows: EconomyBusinessRow[] = [
  row("b1", "永乐香铺", "香料", "open"),
  row("b2", "孙记茶坊", "茶坊", "out_of_stock"),
  row("b3", "王家丝帛", "布帛", "closed"),
  row("b4", "刘家茶肆", "茶坊", "open"),
];

describe("business list model", () => {
  it("filters by state without reordering", () => {
    expect(filterBusinesses(rows, "", "all").map((r) => r.id)).toEqual(["b1", "b2", "b3", "b4"]);
    expect(filterBusinesses(rows, "", "open").map((r) => r.id)).toEqual(["b1", "b4"]);
    expect(filterBusinesses(rows, "", "short").map((r) => r.id)).toEqual(["b2"]);
  });

  it("searches name and trade label, ignoring case and padding", () => {
    expect(filterBusinesses(rows, " 茶 ", "all").map((r) => r.id)).toEqual(["b2", "b4"]);
    expect(filterBusinesses(rows, "香", "all").map((r) => r.id)).toEqual(["b1"]);
    expect(filterBusinesses(rows, "不存在", "all")).toEqual([]);
  });

  it("combines search with the state filter", () => {
    expect(filterBusinesses(rows, "茶", "open").map((r) => r.id)).toEqual(["b4"]);
  });

  it("groups by trade in arrival order and keeps empty groups out", () => {
    const groups = groupBusinesses(filterBusinesses(rows, "", "all"));
    expect(groups.map(([label]) => label)).toEqual(["香料", "茶坊", "布帛"]);
    expect(groups[1][1].map((r) => r.id)).toEqual(["b2", "b4"]);
    expect(groupBusinesses([])).toEqual([]);
  });

  it("offers three state filters with 全部 first", () => {
    expect(BUSINESS_STATE_FILTERS.map((f) => f.key)).toEqual(["all", "open", "short"]);
  });
});
