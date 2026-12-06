import { describe, expect, it } from "vitest";
import type { EconomyBusinessRow, EconomySnapshot } from "../../../src/simulation/economy/economy-types";
import { buildEconomyOverlay, type EconomyLayerState } from "../../../src/render/economy/economy-overlay-data";
import type { Building } from "../../../src/world/types";

const OFF: EconomyLayerState = {
  businesses: false,
  stock: false,
  procurement: false,
  production: false,
  goodsFlow: false,
  customers: false,
  shortages: false,
};

function row(overrides: Partial<EconomyBusinessRow> & { id: string; buildingId: string }): EconomyBusinessRow {
  return {
    id: overrides.id,
    name: overrides.id,
    trade: overrides.trade ?? "grocery",
    tradeLabel: "杂货铺",
    buildingId: overrides.buildingId,
    operatingState: overrides.operatingState ?? "open",
    staff: 1,
    presentStaff: 1,
    stockUnits: overrides.stockUnits ?? 10,
    accountBalance: 100,
    revenue: 0,
    unitsSold: 0,
    offerCount: 0,
  };
}

function building(id: string, x: number, z: number): Building {
  return { id, position: { x, y: 0, z } } as unknown as Building;
}

function snapshot(overrides: Partial<EconomySnapshot> & { businesses: EconomyBusinessRow[] }): EconomySnapshot {
  return {
    businesses: overrides.businesses,
    orders: overrides.orders ?? [],
    customers: overrides.customers ?? [],
    crafts: overrides.crafts ?? [],
  } as unknown as EconomySnapshot;
}

describe("经济图层几何", () => {
  it("商业分布图层按营业状态着色", () => {
    const data = buildEconomyOverlay(
      snapshot({
        businesses: [row({ id: "b1", buildingId: "bldg-1", operatingState: "open" }), row({ id: "b2", buildingId: "bldg-2", operatingState: "out_of_stock" })],
      }),
      [building("bldg-1", 10, 0), building("bldg-2", -10, 0)],
      { ...OFF, businesses: true }
    );
    expect(data.markers).toHaveLength(2);
    expect(data.markers[0]!.height).toBeCloseTo(1.2);
    expect(data.markers.map((marker) => marker.color)).toEqual(["#6fcf7a", "#e06c6c"]);
  });

  it("库存图层的高度随件数增长并封顶", () => {
    const small = buildEconomyOverlay(
      snapshot({ businesses: [row({ id: "a", buildingId: "bldg-1", stockUnits: 0 })] }),
      [building("bldg-1", 0, 0)],
      { ...OFF, stock: true }
    );
    const large = buildEconomyOverlay(
      snapshot({ businesses: [row({ id: "a", buildingId: "bldg-1", stockUnits: 4000 })] }),
      [building("bldg-1", 0, 0)],
      { ...OFF, stock: true }
    );
    expect(small.markers[0]!.height).toBeCloseTo(0.8);
    expect(large.markers[0]!.height).toBeCloseTo(5.8);
  });

  it("缺货图层只标缺货或零库存的店", () => {
    const data = buildEconomyOverlay(
      snapshot({
        businesses: [
          row({ id: "a", buildingId: "bldg-1", operatingState: "open", stockUnits: 4 }),
          row({ id: "b", buildingId: "bldg-2", operatingState: "out_of_stock", stockUnits: 0 }),
          row({ id: "c", buildingId: "bldg-3", operatingState: "open", stockUnits: 0 }),
        ],
      }),
      [building("bldg-1", 0, 0), building("bldg-2", 5, 0), building("bldg-3", 9, 0)],
      { ...OFF, shortages: true }
    );
    expect(data.markers.map((marker) => marker.x)).toEqual([5, 9]);
  });

  it("采购路线连起供应商与买家的建筑，货物流向只画已派出单", () => {
    const orders = [
      { id: "po-1", supplierBuildingId: "bldg-1", buyerBuildingId: "bldg-2", goodsId: "cloth", quantity: 8, status: "approved" as const },
      { id: "po-2", supplierBuildingId: "bldg-1", buyerBuildingId: "bldg-3", goodsId: "rice", quantity: 4, status: "dispatched" as const },
    ];
    const buildings = [building("bldg-1", 0, 0), building("bldg-2", 20, 0), building("bldg-3", 0, 20)];
    const procurement = buildEconomyOverlay(snapshot({ businesses: [], orders }), buildings, { ...OFF, procurement: true });
    const flow = buildEconomyOverlay(snapshot({ businesses: [], orders }), buildings, { ...OFF, goodsFlow: true });
    expect(procurement.lines).toHaveLength(2);
    expect(procurement.lines[0]).toMatchObject({ x1: 0, z1: 0, x2: 20, z2: 0 });
    expect(flow.lines).toHaveLength(1);
    expect(flow.lines[0]!.z2).toBe(20);
  });
});
