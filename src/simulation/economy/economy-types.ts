import type { BusinessOperatingState, TradeKind } from "./business/business-types";
import type { DemandSummary, ShoppingIntentStatus } from "./demand/demand-types";
import type { LedgerTotals } from "./finance/ledger-types";
import type { MarketPriceRow } from "./market/market-types";
import type { ExternalSupplySummary } from "./procurement/external-supply";
import type { ProcurementSummary, PurchaseOrderStatus } from "./procurement/procurement-types";
import type { ProductionSummary } from "./production/production-engine";

export interface EconomyBusinessRow {
  id: string;
  name: string;
  trade: TradeKind;
  tradeLabel: string;
  buildingId: string;
  operatingState: BusinessOperatingState;
  staff: number;
  presentStaff: number;
  stockUnits: number;
  accountBalance: number;
  revenue: number;
  unitsSold: number;
  offerCount: number;
}

export interface EconomyInventoryRow {
  id: string;
  ownerId: string;
  locationId: string;
  units: number;
  weightKg: number;
  capacityUnits: number;
  capacityKg: number;
  lines: number;
}

/** Shelves worth telling the ecology layer about, in one cheap pass. */
export interface EconomyStockAlerts {
  minute: number;
  businesses: number;
  /** Shops with at least one restock rule completely bare. */
  outOfStock: number;
  /** Shops still trading but under a safety stock on some line. */
  lowStock: number;
}

export interface EconomySummary {
  minute: number;
  minuteOfDay: number;
  dayIndex: number;
  businesses: number;
  openBusinesses: number;
  closedBusinesses: number;
  outOfStockBusinesses: number;
  goodsKinds: number;
  stockUnits: number;
  stockValue: number;
  transactions: {
    attempts: number;
    completed: number;
    failed: number;
    unitsSold: number;
    revenue: number;
    spend: number;
  };
  demand: DemandSummary;
  production: ProductionSummary;
  procurement: ProcurementSummary;
  supply: ExternalSupplySummary;
  households: number;
  moneySupply: number;
  operatorBalance: number;
  eventCount: number;
}

export interface EconomyFlowOrder {
  id: string;
  supplierBuildingId: string;
  buyerBuildingId: string;
  goodsId: string;
  quantity: number;
  status: PurchaseOrderStatus;
}

export interface EconomyCustomerMarker {
  businessId: string;
  goodsId: string;
  quantity: number;
  status: ShoppingIntentStatus;
}

export interface EconomyCraftMarker {
  businessId: string;
  goodsId: string;
  quantity: number;
}

export interface EconomySnapshot {
  summary: EconomySummary;
  businesses: EconomyBusinessRow[];
  inventories: EconomyInventoryRow[];
  market: MarketPriceRow[];
  ledger: LedgerTotals;
  /** Restock orders still on the road, in building-to-building form for the map overlay. */
  orders: EconomyFlowOrder[];
  /** Shoppers who have picked a shop but not reached it yet. */
  customers: EconomyCustomerMarker[];
  /** Workshop orders in process. */
  crafts: EconomyCraftMarker[];
}
