import { seededRandom } from "../../core/random";
import type { PortAssets, PortFacility } from "../../world/ports";
import type { BoatAgent } from "../boats/boat-agent";
import type { BoatSystem } from "../boats/boat-system";
import type { VehicleSystem } from "../vehicles/vehicle-system";
import type { VehicleAgent } from "../vehicles/vehicle-agent";
import { loadingMinutes } from "../ports/loading-system";
import { unloadingMinutes } from "../ports/unloading-system";
import { cargoClass } from "./cargo-transfer";
import { FREIGHT_TYPES } from "./freight-types";
import {
  emptyLogisticsStats,
  type FreightCargo,
  type LogisticsStats,
  type TransportTask,
} from "./logistics-types";
import { createCargo, createTask, resetCargoSequence, resetTransportTaskSequence } from "./transport-task-generator";
import { WarehouseSystem, type CargoStack } from "./warehouse-system";

export interface DispatchDeps {
  ports: PortAssets;
  boats: BoatSystem;
  vehicles: VehicleSystem;
  /** Seeds restock demand so a run is reproducible. */
  seed?: string;
  /**
   * Stage-5 rolls its own shop demand so carts keep moving out of the box.
   * Stage 6 turns it off and drives restocking from purchase orders instead.
   */
  ambientDemand?: boolean;
}

interface Dwell {
  minutes: number;
}

const VEHICLE_UNLOAD_MINUTES = 4;
const MAX_SEEDED_VOYAGES = 3;

/**
 * Cargo state machine. It only sees systems and ports: no renderer, no scene,
 * no geometry. Every transfer is measured in simulated minutes.
 */
export class LogisticsDispatcher {
  readonly cargos = new Map<string, FreightCargo>();
  readonly tasks: TransportTask[] = [];
  readonly warehouses = new WarehouseSystem();
  private readonly dwell = new Map<string, Dwell>();
  private readonly cargoByBoat = new Map<string, string>();
  private minute = 0;
  private transferredUnits = 0;
  private deliveryMinutes = 0;
  private deliveredCount = 0;
  private readonly demandSeed: string;
  private demandCursor = 0;
  private demandMinutes = 0;
  private readonly ambientDemand: boolean;
  private readonly deliveryListeners: ((task: TransportTask, cargo: FreightCargo) => void)[] = [];
  /** Minutes between shop restocks; without them the streets empty out by mid-morning. */
  private static readonly DEMAND_INTERVAL_MINUTES = 3;
  private static readonly MAX_OPEN_TASKS = 12;
  private static readonly MAX_ACTIVE_VOYAGES = 5;

  constructor(private readonly deps: DispatchDeps) {
    this.demandSeed = deps.seed ?? "logistics";
    this.ambientDemand = deps.ambientDemand ?? true;
    for (const facility of deps.ports.facilities) this.warehouses.setCapacity(facility.id, facility.capacity);
  }

  get ports(): PortAssets {
    return this.deps.ports;
  }

  facility(facilityId: string): PortFacility | null {
    return (
      this.deps.ports.facilities.find((facility) => facility.id === facilityId || facility.ownerId === facilityId) ?? null
    );
  }

  private facilityOfSlot(slotId: string): PortFacility | null {
    const slot = this.deps.boats.slot(slotId);
    if (!slot) return null;
    return this.deps.ports.facilities.find((facility) => facility.kind === "dock" && facility.ownerId === slot.dockId) ?? null;
  }

  private freeSlotOf(facility: PortFacility): string | null {
    for (const slotId of facility.slotIds) {
      if (this.deps.boats.docks.isFree(slotId)) return slotId;
    }
    return null;
  }

  private sideOf(position: { x: number }): number {
    return position.x < -12 ? -1 : 1;
  }

  /** Loads a few river boats and sends them to the far bank. */
  seed(): void {
    resetTransportTaskSequence();
    resetCargoSequence();
    const docks = this.deps.ports.facilities.filter((facility) => facility.kind === "dock").sort((a, b) => a.id.localeCompare(b.id));
    const cargoBoats = this.deps.boats.agents.filter((agent) => agent.frame.preset.capacity >= 20);
    let made = 0;
    for (const boat of cargoBoats) {
      if (made >= MAX_SEEDED_VOYAGES) break;
      const homeSlotId = boat.frame.homeSlotId;
      if (!homeSlotId) continue;
      const home = this.facilityOfSlot(homeSlotId);
      if (!home) continue;
      const candidates = docks
        .filter((dock) => dock.id !== home.id && this.freeSlotOf(dock) !== null)
        .sort((a, b) => a.id.localeCompare(b.id));
      const across = candidates.filter((dock) => this.sideOf(dock.position) !== this.sideOf(home.position));
      const destination = (across.length > 0 ? across : candidates)[0];
      if (!destination) continue;
      const slotId = this.freeSlotOf(destination);
      if (!slotId) continue;
      const freight = FREIGHT_TYPES[(made * 3) % FREIGHT_TYPES.length]!;
      const cargo = createCargo({
        type: freight.id,
        quantity: 10 + made * 3,
        sourceLocationId: home.id,
        destinationLocationId: destination.id,
      });
      const task = createTask({
        cargo,
        sourceLocationId: home.id,
        destinationLocationId: destination.id,
        transportMode: "ship",
        minute: this.minute,
      });
      this.cargos.set(cargo.id, cargo);
      this.tasks.push(task);
      if (!this.deps.boats.dispatch(boat.id, slotId, task.id)) {
        task.status = "failed";
        continue;
      }
      task.status = "in_transit";
      task.assignedEntityId = boat.id;
      task.startedAt = this.minute;
      cargo.status = "in_transit";
      cargo.carriedBy = boat.id;
      boat.frame.entity.currentCargo = cargo.quantity;
      this.cargoByBoat.set(boat.id, cargo.id);
      made += 1;
    }
  }

  advance(minutes: number, minute: number): void {
    this.minute = minute;
    this.advanceBoats(minutes);
    this.advanceVehicles(minutes);
    if (this.ambientDemand) this.generateDemand(minutes);
    this.assignQueued();
  }

  /** Called once for every delivered cargo, so the economy can book the goods in. */
  onDelivery(listener: (task: TransportTask, cargo: FreightCargo) => void): void {
    this.deliveryListeners.push(listener);
  }

  /**
   * Queues one freight movement for another system (stage 6 purchase orders).
   * It never assigns a vehicle: assignQueued does that on the next tick.
   */
  enqueueRestock(input: {
    type: string;
    quantity: number;
    sourceLocationId: string;
    destinationLocationId: string;
    transportMode?: "cart" | "ship";
  }): { ok: boolean; cargoId?: string; taskId?: string; reason?: string } {
    if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
      return { ok: false, reason: "invalid-quantity" };
    }
    const source = this.facility(input.sourceLocationId);
    if (!source) return { ok: false, reason: "unknown-source" };
    const destination = this.facility(input.destinationLocationId);
    if (!destination) return { ok: false, reason: "unknown-destination" };
    const cargo = createCargo({
      type: input.type,
      quantity: input.quantity,
      sourceLocationId: source.id,
      destinationLocationId: destination.id,
    });
    const task = createTask({
      cargo,
      sourceLocationId: source.id,
      destinationLocationId: destination.id,
      transportMode: input.transportMode ?? "cart",
      minute: this.minute,
    });
    this.cargos.set(cargo.id, cargo);
    this.tasks.push(task);
    return { ok: true, cargoId: cargo.id, taskId: task.id };
  }

  private notifyDelivery(task: TransportTask, cargo: FreightCargo): void {
    for (const listener of this.deliveryListeners) listener(task, cargo);
  }

  private taskOf(cargoId: string, mode: string): TransportTask | undefined {
    return this.tasks.find((task) => task.cargoId === cargoId && task.transportMode === mode);
  }

  private advanceBoats(minutes: number): void {
    for (const boat of this.deps.boats.agents) {
      const cargoId = this.cargoByBoat.get(boat.id);
      if (!cargoId) continue;
      if (boat.state !== "unloading" && boat.state !== "loading") continue;
      const targetSlotId = boat.frame.targetSlotId;
      if (!targetSlotId) continue;
      const facility = this.facilityOfSlot(targetSlotId);
      const cargo = this.cargos.get(cargoId);
      if (!facility || !cargo) continue;
      const key = "boat:" + boat.id;
      const entry = this.dwell.get(key) ?? { minutes: 0 };
      entry.minutes += minutes;
      this.dwell.set(key, entry);
      cargo.status = "unloading";
      const required =
        boat.state === "unloading"
          ? unloadingMinutes(cargo.quantity, boat.frame.preset.crew, cargoClass(cargo))
          : loadingMinutes(cargo.quantity, boat.frame.preset.crew, cargoClass(cargo));
      if (entry.minutes < required) continue;
      cargo.status = "stored";
      cargo.lastLocationId = facility.id;
      delete cargo.carriedBy;
      this.warehouses.store(facility.id, cargo);
      this.transferredUnits += cargo.quantity;
      boat.frame.entity.currentCargo = 0;
      this.deps.boats.finishBerth(boat.id);
      this.dwell.delete(key);
      this.cargoByBoat.delete(boat.id);
      const shipTask = this.taskOf(cargo.id, "ship");
      if (shipTask) {
        shipTask.status = "delivered";
        shipTask.finishedAt = this.minute;
        this.deliveredCount += 1;
        this.deliveryMinutes += this.minute - shipTask.createdAt;
        this.notifyDelivery(shipTask, cargo);
      }
      const warehouse = this.nearestFacility(facility, "warehouse") ?? this.nearestFacility(facility, "shop");
      if (!warehouse) continue;
      cargo.destinationLocationId = warehouse.id;
      const next = createTask({
        cargo,
        sourceLocationId: facility.id,
        destinationLocationId: warehouse.id,
        transportMode: "porter",
        minute: this.minute,
      });
      this.tasks.push(next);
      this.scheduleReturnVoyage(boat, facility);
    }
    // Idle cargo boats at a berth pick up the next voyage instead of waiting
    // for a passenger that will never come.
    for (const boat of this.deps.boats.agents) {
      if (boat.hasRoute || this.cargoByBoat.has(boat.id)) continue;
      if (boat.state !== "ready" && boat.state !== "loading" && boat.state !== "unloading" && boat.state !== "anchored") continue;
      const berth = this.deps.boats.docks.berthOf(boat.id);
      if (!berth) continue;
      const facility = this.facilityOfSlot(berth.slotId);
      if (!facility) continue;
      this.scheduleReturnVoyage(boat, facility);
    }
  }

  /**
   * A boat that has just unloaded takes a fresh cargo to the far bank instead
   * of idling until sunset; this keeps the river and both arches busy.
   */
  private scheduleReturnVoyage(boat: BoatAgent, from: PortFacility): void {
    if (boat.hasRoute) return;
    if (boat.frame.preset.capacity < 20) return;
    const active = this.deps.boats.agents.filter((agent) => agent.hasRoute).length;
    if (active >= LogisticsDispatcher.MAX_ACTIVE_VOYAGES) return;
    const docks = this.deps.ports.facilities
      .filter((facility) => facility.kind === "dock" && facility.id !== from.id && this.freeSlotOf(facility) !== null)
      .sort((a, b) => a.id.localeCompare(b.id));
    if (docks.length === 0) return;
    const across = docks.filter((dock) => this.sideOf(dock.position) !== this.sideOf(from.position));
    const destination = (across.length > 0 ? across : docks)[0];
    if (!destination) return;
    const slotId = this.freeSlotOf(destination);
    if (!slotId) return;
    const random = seededRandom(`${this.demandSeed}:voyage:${boat.id}:${this.tasks.length}`);
    const freight = FREIGHT_TYPES[Math.floor(random() * FREIGHT_TYPES.length)] ?? FREIGHT_TYPES[0]!;
    const quantity = 8 + Math.floor(random() * 8);
    const cargo = createCargo({
      type: freight.id,
      quantity,
      sourceLocationId: from.id,
      destinationLocationId: destination.id,
    });
    const task = createTask({
      cargo,
      sourceLocationId: from.id,
      destinationLocationId: destination.id,
      transportMode: "ship",
      minute: this.minute,
    });
    this.cargos.set(cargo.id, cargo);
    this.tasks.push(task);
    if (!this.deps.boats.dispatch(boat.id, slotId, task.id)) {
      // Roll the booking back: no ghost task, no ghost cargo.
      this.tasks.pop();
      this.cargos.delete(cargo.id);
      return;
    }
    task.status = "in_transit";
    task.assignedEntityId = boat.id;
    task.startedAt = this.minute;
    cargo.status = "in_transit";
    cargo.carriedBy = boat.id;
    boat.frame.entity.currentCargo = cargo.quantity;
    this.cargoByBoat.set(boat.id, cargo.id);
  }

  /** Shops restock from the nearest warehouse or dock, which keeps carts moving. */
  private generateDemand(minutes: number): void {
    this.demandMinutes += minutes;
    if (this.demandMinutes < LogisticsDispatcher.DEMAND_INTERVAL_MINUTES) return;
    this.demandMinutes = 0;
    const open = this.tasks.filter(
      (task) => task.status === "queued" || task.status === "assigned" || task.status === "in_transit",
    ).length;
    if (open >= LogisticsDispatcher.MAX_OPEN_TASKS) return;
    const shops = this.deps.ports.facilities
      .filter((facility) => facility.kind === "shop")
      .sort((a, b) => a.id.localeCompare(b.id));
    if (shops.length === 0) return;
    const shop = shops[this.demandCursor % shops.length];
    this.demandCursor += 1;
    if (!shop) return;
    const warehouses = this.deps.ports.facilities.filter((facility) => facility.kind === "warehouse");
    const source =
      warehouses.length > 0 ? this.nearestFacilityIn(shop, warehouses) : this.nearestFacility(shop, "dock");
    if (!source) return;
    const random = seededRandom(`${this.demandSeed}:demand:${this.demandCursor}`);
    const freight = FREIGHT_TYPES[Math.floor(random() * FREIGHT_TYPES.length)] ?? FREIGHT_TYPES[0]!;
    const quantity = 3 + Math.floor(random() * 6);
    const cargo = createCargo({
      type: freight.id,
      quantity,
      sourceLocationId: source.id,
      destinationLocationId: shop.id,
    });
    const task = createTask({
      cargo,
      sourceLocationId: source.id,
      destinationLocationId: shop.id,
      transportMode: "cart",
      minute: this.minute,
    });
    this.cargos.set(cargo.id, cargo);
    this.tasks.push(task);
  }

  private nearestFacilityIn(from: PortFacility, facilities: PortFacility[]): PortFacility | null {
    let best: PortFacility | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const facility of facilities) {
      if (facility.id === from.id) continue;
      const distance = Math.hypot(facility.position.x - from.position.x, facility.position.z - from.position.z);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = facility;
      }
    }
    return best;
  }

  private nearestFacility(from: PortFacility, kind: string): PortFacility | null {
    let best: PortFacility | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const facility of this.deps.ports.facilities) {
      if (facility.kind !== kind || facility.id === from.id) continue;
      const distance = Math.hypot(facility.position.x - from.position.x, facility.position.z - from.position.z);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = facility;
      }
    }
    return best;
  }

  private activeTaskOf(vehicleId: string): TransportTask | undefined {
    return this.tasks.find(
      (task) => task.assignedEntityId === vehicleId && (task.status === "assigned" || task.status === "in_transit" || task.status === "unloading"),
    );
  }

  private advanceVehicles(minutes: number): void {
    for (const agent of this.deps.vehicles.agents) {
      const task = this.activeTaskOf(agent.id);
      if (!task) continue;
      const cargo = this.cargos.get(task.cargoId);
      if (!cargo) continue;
      const key = "vehicle:" + agent.id;
      if (agent.state() === "arrived") {
        agent.setState("unloading");
        this.dwell.set(key, { minutes: 0 });
        cargo.status = "unloading";
        task.status = "unloading";
      }
      const entry = this.dwell.get(key);
      if (!entry) continue;
      entry.minutes += minutes;
      this.dwell.set(key, entry);
      if (entry.minutes < VEHICLE_UNLOAD_MINUTES) continue;
      const destination = this.facility(task.destinationLocationId);
      cargo.status = "delivered";
      cargo.lastLocationId = destination?.id ?? task.destinationLocationId;
      task.status = "delivered";
      task.finishedAt = this.minute;
      this.deliveredCount += 1;
      this.deliveryMinutes += this.minute - task.createdAt;
      this.transferredUnits += cargo.quantity;
      this.notifyDelivery(task, cargo);
      if (destination) this.warehouses.store(destination.id, cargo);
      agent.frame.entity.currentLoad = 0;
      agent.clearRoute();
      if (destination) agent.setHomeZone(destination.zoneId);
      this.dwell.delete(key);
    }
  }

  private assignQueued(): void {
    for (const task of this.tasks) {
      if (task.status !== "queued") continue;
      const cargo = this.cargos.get(task.cargoId);
      if (!cargo) {
        task.status = "failed";
        continue;
      }
      if (task.transportMode === "ship") {
        const boat = this.deps.boats.agents.find((agent) => !agent.hasRoute && agent.state !== "blocked" && agent.frame.preset.capacity >= 20);
        const destination = this.facility(task.destinationLocationId);
        if (!boat || !destination) continue;
        const slotId = this.freeSlotOf(destination);
        if (!slotId) continue;
        if (!this.deps.boats.dispatch(boat.id, slotId, task.id)) continue;
        task.status = "in_transit";
        task.assignedEntityId = boat.id;
        task.startedAt = this.minute;
        cargo.status = "in_transit";
        cargo.carriedBy = boat.id;
        boat.frame.entity.currentCargo = cargo.quantity;
        this.cargoByBoat.set(boat.id, cargo.id);
        continue;
      }
      const destination = this.facility(task.destinationLocationId);
      if (!destination) continue;
      if (this.deps.vehicles.zone(destination.zoneId) === null) continue;
      const source = this.facility(task.sourceLocationId);
      if (this.deps.vehicles.zone(source?.zoneId ?? task.sourceLocationId) === null) continue;
      // Try the candidates in order: a cart that cannot route there must not
      // swallow the task, so the next one gets a turn.
      for (const agent of this.candidateVehicles(cargo)) {
        if (!this.deps.vehicles.dispatch(agent.id, destination.zoneId, task.id)) continue;
        task.status = "in_transit";
        task.assignedEntityId = agent.id;
        task.startedAt = this.minute;
        cargo.status = "in_transit";
        cargo.carriedBy = agent.id;
        agent.frame.entity.currentLoad = Math.min(agent.frame.entity.capacity, cargo.quantity);
        break;
      }
    }
  }

  private candidateVehicles(cargo: FreightCargo): VehicleAgent[] {
    const idle = this.deps.vehicles.agents.filter(
      (agent) =>
        !agent.hasRoute &&
        agent.frame.entity.type !== "sedan_chair" &&
        (agent.state() === "idle" || agent.state() === "arrived" || agent.state() === "ready"),
    );
    const fits = idle.filter((agent) => agent.frame.entity.capacity >= cargo.quantity);
    const pool = fits.length > 0 ? fits : idle;
    const heavy = cargo.weight >= 8;
    const score = (type: string): number => (heavy ? (type === "wheelbarrow" ? 2 : 0) : type === "hand_cart" ? 2 : 0);
    return [...pool].sort(
      (a, b) => score(a.frame.entity.type) - score(b.frame.entity.type) || a.id.localeCompare(b.id),
    );
  }

  stats(): LogisticsStats {
    const stats = emptyLogisticsStats();
    stats.tasksTotal = this.tasks.length;
    stats.shipTasks = this.tasks.filter((task) => task.transportMode === "ship").length;
    stats.cartTasks = this.tasks.filter((task) => task.transportMode !== "ship").length;
    for (const task of this.tasks) {
      if (task.status === "delivered") stats.tasksDelivered += 1;
      else if (task.status === "failed") stats.tasksFailed += 1;
      else if (task.status === "queued") stats.tasksQueued += 1;
      else stats.tasksActive += 1;
    }
    for (const cargo of this.cargos.values()) {
      stats.cargoTotal += 1;
      if (cargo.status === "stored") stats.cargoStored += 1;
      else if (cargo.status === "delivered") stats.cargoDelivered += 1;
      else stats.cargoInTransit += 1;
    }
    stats.transferredUnits = this.transferredUnits;
    stats.averageDeliveryMinutes = this.deliveredCount === 0 ? 0 : Math.round((this.deliveryMinutes / this.deliveredCount) * 10) / 10;
    return stats;
  }

  cargoList(): FreightCargo[] {
    return [...this.cargos.values()].sort((a, b) => a.id.localeCompare(b.id));
  }

  taskList(): TransportTask[] {
    return [...this.tasks].sort((a, b) => a.id.localeCompare(b.id));
  }

  inventory(facilityId: string): CargoStack[] {
    return this.warehouses.inventory(facilityId);
  }
}
