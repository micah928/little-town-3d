import { GOODS } from "../../../src/data/economy/goods";
import type { EconomyBusiness } from "../../../src/simulation/economy/business/business-types";
import { GoodsCatalog } from "../../../src/simulation/economy/catalog/goods-catalog";
import { AccountManager } from "../../../src/simulation/economy/finance/account-manager";
import { accountIdFor } from "../../../src/simulation/economy/finance/account-types";
import { LedgerManager } from "../../../src/simulation/economy/finance/ledger-manager";
import { InventoryManager } from "../../../src/simulation/economy/inventory/inventory-manager";
import { PriceManager } from "../../../src/simulation/economy/market/price-manager";
import { ProcurementSystem, type RestockTransport } from "../../../src/simulation/economy/procurement/procurement-system";
import { SupplierRegistry } from "../../../src/simulation/economy/procurement/supplier-registry";

export const catalog = new GoodsCatalog(GOODS);

export interface EnqueuedRestock {
  type: string;
  quantity: number;
  sourceLocationId: string;
  destinationLocationId: string;
  transportMode?: "cart" | "ship";
}

export class FakeDispatcher implements RestockTransport {
  readonly calls: EnqueuedRestock[] = [];
  accept = true;
  failReason = "unknown-source";

  enqueueRestock(input: EnqueuedRestock): { ok: boolean; cargoId?: string; taskId?: string; reason?: string } {
    this.calls.push({ ...input });
    if (!this.accept) return { ok: false, reason: this.failReason };
    return { ok: true, cargoId: `cargo-${this.calls.length}`, taskId: `task-${this.calls.length}` };
  }
}

export const OPEN_ALL_DAY = [{ openMinute: 0, closeMinute: 1440 }];

export function makeBusiness(overrides: Partial<EconomyBusiness> & Pick<EconomyBusiness, "id" | "trade">): EconomyBusiness {
  const id = overrides.id;
  return {
    buildingId: id,
    name: id,
    type: overrides.trade === "warehouse" ? "warehouse" : "storefront",
    ownerResidentIds: [],
    staffResidentIds: [],
    openingHours: OPEN_ALL_DAY,
    capacity: 4,
    inventoryId: "inv:" + id,
    accountId: accountIdFor("business", id),
    productIds: [],
    recipeIds: [],
    restockRules: [],
    operatingState: "open",
    wholesale: false,
    locationId: id,
    ...overrides,
  } as EconomyBusiness;
}

export interface WorkspaceOptions {
  /** Override the yard each building maps to; the default gives every building its own. */
  facilityIdFor?: (buildingId: string) => string;
}

export function workspace(options: WorkspaceOptions = {}) {
  const inventories = new InventoryManager(catalog);
  const ledger = new LedgerManager();
  const accounts = new AccountManager(ledger);
  const prices = new PriceManager(catalog);

  const shop = makeBusiness({
    id: "shop-1",
    trade: "cloth-shop",
    productIds: ["cloth"],
    restockRules: [{ goodsId: "cloth", targetStock: 10, safetyStock: 3 }],
  });
  const warehouse = makeBusiness({
    id: "wh-1",
    trade: "warehouse",
    wholesale: true,
    productIds: ["cloth"],
  });

  for (const business of [shop, warehouse]) {
    inventories.create({ id: business.inventoryId, ownerId: business.id, locationId: business.buildingId, capacityUnits: 400, capacityKg: 2000 });
    accounts.open({ ownerId: business.id, ownerType: "business", balance: business.id === "shop-1" ? 5000 : 200 });
  }
  inventories.receive(warehouse.inventoryId, {
    goodsId: "cloth",
    quantity: 20,
    unitCost: 90,
    sourceLocationId: "outside",
    atMinute: 0,
  });
  // The shop starts with a nearly empty shelf: two bolts left, safety level three.
  inventories.receive(shop.inventoryId, {
    goodsId: "cloth",
    quantity: 2,
    unitCost: 100,
    sourceLocationId: "wh-1",
    atMinute: 0,
  });

  const suppliers = new SupplierRegistry([shop, warehouse], inventories, prices, catalog);
  const dispatcher = new FakeDispatcher();
  const procurement = new ProcurementSystem({
    businesses: [shop, warehouse],
    suppliers,
    inventories,
    accounts,
    catalog,
    dispatcher,
    facilityIdFor: options.facilityIdFor ?? ((buildingId) => "facility:" + buildingId),
  });

  return { inventories, ledger, accounts, prices, shop, warehouse, suppliers, dispatcher, procurement };
}
