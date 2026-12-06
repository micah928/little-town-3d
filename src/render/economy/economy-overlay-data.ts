import type { EconomyBusinessRow, EconomySnapshot } from "../../simulation/economy/economy-types";
import type { Building } from "../../world/types";

export interface EconomyMarker {
  x: number;
  y: number;
  z: number;
  height: number;
  color: string;
}

export interface EconomyLine {
  x1: number;
  y1: number;
  z1: number;
  x2: number;
  y2: number;
  z2: number;
  color: string;
}

export interface EconomyLayerState {
  businesses: boolean;
  stock: boolean;
  procurement: boolean;
  production: boolean;
  goodsFlow: boolean;
  customers: boolean;
  shortages: boolean;
}

export interface EconomyOverlayData {
  markers: EconomyMarker[];
  lines: EconomyLine[];
}

export const ECONOMY_MARKER_LIMIT = 96;
export const ECONOMY_LINE_LIMIT = 48;
export const ECONOMY_LINE_HEIGHT = 6;

const STATE_COLOURS: Record<string, string> = {
  open: "#6fcf7a",
  preparing: "#e0b45c",
  closing: "#c9b98a",
  paused: "#9aa0a6",
  closed: "#767d86",
  out_of_stock: "#e06c6c",
};
const STOCK_COLOUR = "#7fb2e0";
const PRODUCTION_COLOUR = "#a985e0";
const CUSTOMER_COLOUR = "#6fd6c8";
const SHORTAGE_COLOUR = "#e06c6c";
const PROCUREMENT_COLOUR = "#d8a75a";
const FLOW_COLOUR = "#8fd3a0";

function markerFor(
  building: Building | undefined,
  height: number,
  color: string
): EconomyMarker | null {
  if (!building) return null;
  // Columns start above the roof: a shop's interior is solid, so a bar rising
  // from the ground would be hidden inside the building.
  return { x: building.position.x, y: building.position.y + building.height + 0.25, z: building.position.z, height, color };
}

function stockHeight(row: EconomyBusinessRow): number {
  return 0.8 + Math.min(5, row.stockUnits / 40);
}

/**
 * Turns an economy snapshot into flat map geometry. Pure so the layers can be
 * asserted in tests without a renderer; the React component only writes these
 * values into one InstancedMesh and one LineSegments.
 */
export function buildEconomyOverlay(
  snapshot: EconomySnapshot,
  buildings: Building[],
  layers: EconomyLayerState
): EconomyOverlayData {
  const byId = new Map(buildings.map((building) => [building.id, building] as const));
  const markers = new Map<string, EconomyMarker>();

  const put = (row: EconomyBusinessRow, marker: EconomyMarker | null): void => {
    if (marker) markers.set(row.id, marker);
  };

  if (layers.businesses) {
    for (const row of snapshot.businesses) {
      put(row, markerFor(byId.get(row.buildingId), 1.2, STATE_COLOURS[row.operatingState] ?? STATE_COLOURS.closed!));
    }
  }
  if (layers.stock) {
    for (const row of snapshot.businesses) {
      put(row, markerFor(byId.get(row.buildingId), stockHeight(row), STOCK_COLOUR));
    }
  }
  if (layers.customers) {
    const counts = new Map<string, number>();
    for (const customer of snapshot.customers) {
      counts.set(customer.businessId, (counts.get(customer.businessId) ?? 0) + customer.quantity);
    }
    for (const row of snapshot.businesses) {
      const shoppers = counts.get(row.id);
      if (!shoppers) continue;
      put(row, markerFor(byId.get(row.buildingId), Math.min(4, 1.6 + shoppers * 0.2), CUSTOMER_COLOUR));
    }
  }
  if (layers.production) {
    const busy = new Set(snapshot.crafts.map((craft) => craft.businessId));
    for (const row of snapshot.businesses) {
      if (!busy.has(row.id)) continue;
      put(row, markerFor(byId.get(row.buildingId), 3, PRODUCTION_COLOUR));
    }
  }
  if (layers.shortages) {
    for (const row of snapshot.businesses) {
      if (row.operatingState !== "out_of_stock" && row.stockUnits > 0) continue;
      put(row, markerFor(byId.get(row.buildingId), 3.4, SHORTAGE_COLOUR));
    }
  }

  const lines: EconomyLine[] = [];
  if (layers.procurement || layers.goodsFlow) {
    for (const order of snapshot.orders) {
      if (layers.goodsFlow && order.status !== "dispatched") continue;
      const from = byId.get(order.supplierBuildingId);
      const to = byId.get(order.buyerBuildingId);
      if (!from || !to) continue;
      lines.push({
        x1: from.position.x,
        y1: from.position.y + from.height + ECONOMY_LINE_HEIGHT,
        z1: from.position.z,
        x2: to.position.x,
        y2: to.position.y + to.height + ECONOMY_LINE_HEIGHT,
        z2: to.position.z,
        color: layers.goodsFlow ? FLOW_COLOUR : PROCUREMENT_COLOUR,
      });
      if (lines.length >= ECONOMY_LINE_LIMIT) break;
    }
  }

  return { markers: [...markers.values()].slice(0, ECONOMY_MARKER_LIMIT), lines };
}
