import { describe, expect, it } from "vitest";
import type { EconomyBusiness } from "../../../src/simulation/economy/business/business-types";
import { AccountManager } from "../../../src/simulation/economy/finance/account-manager";
import { accountIdFor } from "../../../src/simulation/economy/finance/account-types";
import { LedgerManager } from "../../../src/simulation/economy/finance/ledger-manager";
import { InventoryManager } from "../../../src/simulation/economy/inventory/inventory-manager";
import { ExternalSupplySystem } from "../../../src/simulation/economy/procurement/external-supply";
import { catalog, FakeDispatcher, makeBusiness } from "./_fixture";

interface Rig {
  inventories: InventoryManager;
  accounts: AccountManager;
  ledger: LedgerManager;
  warehouse: EconomyBusiness;
  dispatcher: FakeDispatcher;
  supply: ExternalSupplySystem;
  operatorId: string;
}

function rig(options: { balance?: number; stock?: number } = {}): Rig {
  const inventories = new InventoryManager(catalog);
  const ledger = new LedgerManager();
  const accounts = new AccountManager(ledger);
  const warehouse = makeBusiness({
    id: "wh-1",
    trade: "warehouse",
    wholesale: true,
    productIds: ["cloth"],
    restockRules: [{ goodsId: "cloth", targetStock: 10, safetyStock: 3 }],
  });
  inventories.create({ id: warehouse.inventoryId, ownerId: warehouse.id, locationId: warehouse.buildingId, capacityUnits: 400, capacityKg: 2000 });
  accounts.open({ ownerId: warehouse.id, ownerType: "business", balance: options.balance ?? 2000 });
  const operatorId = accountIdFor("operator", "city");
  accounts.open({ ownerId: "city", ownerType: "operator", balance: 0 });
  if ((options.stock ?? 0) > 0) {
    inventories.receive(warehouse.inventoryId, { goodsId: "cloth", quantity: options.stock ?? 0, unitCost: 90, sourceLocationId: "dock-yard-1", atMinute: 0 });
  }
  const dispatcher = new FakeDispatcher();
  const supply = new ExternalSupplySystem({
    warehouses: [warehouse],
    inventories,
    accounts,
    catalog,
    dispatcher,
    facilityIdFor: (buildingId) => "facility:" + buildingId,
    dockFacilityIds: ["dock-yard-1"],
    operatorAccountId: operatorId,
  });
  return { inventories, accounts, ledger, warehouse, dispatcher, supply, operatorId };
}

describe("river supply into the warehouses", () => {
  it("books a cart from a dock yard when the shelf is short", () => {
    const { supply, dispatcher, accounts, warehouse } = rig();
    const orders = supply.plan(100);

    expect(orders).toHaveLength(1);
    expect(dispatcher.calls[0]).toMatchObject({
      quantity: 10,
      sourceLocationId: "dock-yard-1",
      destinationLocationId: "facility:" + warehouse.buildingId,
      transportMode: "cart",
    });
    expect(orders[0]!.status).toBe("in_transit");
    // Nothing is paid until the carts actually arrive.
    expect(accounts.balanceOf(warehouse.accountId)).toBe(2000);
  });

  it("pays the upstream merchant only when the carts land", () => {
    const { supply, accounts, inventories, warehouse, operatorId, ledger } = rig();
    const order = supply.plan(100)[0]!;

    const landed = supply.receive(order.id, 130);

    expect(landed.ok).toBe(true);
    expect(inventories.quantityOf(warehouse.inventoryId, "cloth")).toBe(order.quantity);
    expect(accounts.balanceOf(warehouse.accountId)).toBe(2000 - order.totalCost);
    expect(accounts.balanceOf(operatorId)).toBe(order.totalCost);
    expect(ledger.filter({ transactionId: "supply:" + order.id + ":payment" })).toHaveLength(2);
    expect(supply.summary()).toMatchObject({ ordered: 1, received: 1, unitsReceived: order.quantity, open: 0 });
  });

  it("cancels without promising money when no cart can be booked", () => {
    const { supply, dispatcher, accounts, warehouse } = rig();
    dispatcher.accept = false;

    const orders = supply.plan(100);

    expect(orders).toHaveLength(0);
    expect(supply.list()[0]?.status).toBe("cancelled");
    expect(supply.list()[0]?.failureReason).toBe("unknown-source");
    expect(accounts.balanceOf(warehouse.accountId)).toBe(2000);
    expect(supply.summary()).toMatchObject({ ordered: 0, cancelled: 1, open: 0 });
  });

  it("shrinks the shipment to the warehouse till", () => {
    const { supply, accounts, warehouse } = rig({ balance: 260 });
    const orders = supply.plan(100);

    expect(orders).toHaveLength(1);
    // cloth wholesales at 116, so a 260 wen till covers exactly two bolts.
    expect(orders[0]!.quantity).toBe(2);
    expect(orders[0]!.totalCost).toBeLessThanOrEqual(accounts.balanceOf(warehouse.accountId));
  });

  it("does not order a second lot while one is still afloat", () => {
    const { supply, inventories, warehouse } = rig();
    const first = supply.plan(100)[0]!;

    expect(supply.plan(130)).toHaveLength(0);
    expect(supply.findByCargoId(first.cargoId!)?.id).toBe(first.id);

    supply.receive(first.id, 160);
    expect(supply.plan(190)).toHaveLength(0);

    inventories.withdraw(warehouse.inventoryId, "cloth", 8);
    expect(supply.plan(220)).toHaveLength(1);
  });
});
