import type { TownWorld } from "../world/types";
import type { TransportAssets } from "../world/transport/transport-types";
import { buildTransportNetwork } from "../world/transport/transport-network-generator";
import { buildWalkNetwork } from "../world/navigation/walk-network-generator";
import type { WaterwayAssets } from "../world/waterway/waterway-types";
import { buildWaterwayNetwork } from "../world/waterway/waterway-generator";
import { buildPorts, validatePorts, type PortAssets, type PortFacility } from "../world/ports";
import { VehicleSystem, DEFAULT_VEHICLE_COUNTS, type VehicleCounts } from "./vehicles/vehicle-system";
import type { VehicleSummary, VehicleTransform } from "./vehicles/vehicle-types";
import { BoatSystem, DEFAULT_BOAT_COUNTS, type BoatCounts } from "./boats/boat-system";
import type { BoatSummary, BoatTransform } from "./boats/boat-types";
import { LogisticsDispatcher } from "./logistics/transport-dispatcher";
import type { LogisticsStats } from "./logistics/logistics-types";
import { TrafficController } from "./traffic/traffic-controller";
import { countPedestrians } from "./traffic/pedestrian-vehicle-interaction";
import type { TrafficStats } from "./traffic/traffic-types";
import type { PedestrianSource } from "./pedestrians/pedestrian-types";
import type { RiverOperationsPolicy } from "./events/river-operations";

/** One simulated-minute slice, so a 180-minute jump equals 180 single steps. */
const CHUNK_MINUTES = 1;
/** Empty carts still roll between yards, so the streets never look abandoned. */
const AMBIENT_INTERVAL_MINUTES = 2;
const MAX_AMBIENT_DISPATCH = 3;
/** Minutes between sightseeing runs of the small craft. */
const AMBIENT_BOAT_MINUTES = 7;

export interface PortSummary {
  id: string;
  kind: string;
  label: string;
  storedWeight: number;
  stackCount: number;
  dockedBoatIds: string[];
  vehicleIds: string[];
}

export interface TransportNetworkSummary {
  nodes: number;
  edges: number;
  loadingZones: number;
  narrowEdges: number;
  bridgeEdges: number;
  waterwayNodes: number;
  waterwayEdges: number;
  dockingSlots: number;
}

export interface TransportSummary {
  vehicles: VehicleSummary;
  boats: BoatSummary;
  traffic: TrafficStats;
  logistics: LogisticsStats;
  ports: PortSummary[];
  network: TransportNetworkSummary;
  bridges: ReturnType<BoatSystem["bridgeReport"]>;
}

export interface TransportSource {
  advance(simMinutes: number, minute: number): void;
  vehicleTransforms(): VehicleTransform[];
  boatTransforms(): BoatTransform[];
  summary(): TransportSummary;
  logisticsStats(): LogisticsStats;
  trafficStats(): TrafficStats;
  setIceCoverage?(coverage: number): void;
  setRiverPolicy?(policy: RiverOperationsPolicy): void;
}

export interface TransportRuntimeOptions {
  vehicleCounts?: VehicleCounts;
  boatCounts?: BoatCounts;
  /** Stage 6 switches this off: shops order stock instead of cargo appearing. */
  ambientDemand?: boolean;
}

/**
 * Owns every moving thing that is not a pedestrian: carts, boats, cargo and
 * right-of-way. It advances on the same simulated clock the residents use.
 */
export class TransportRuntime implements TransportSource {
  readonly transport: TransportAssets;
  readonly waterway: WaterwayAssets;
  readonly ports: PortAssets;
  readonly vehicles: VehicleSystem;
  readonly boats: BoatSystem;
  readonly logistics: LogisticsDispatcher;
  readonly traffic: TrafficController;
  private readonly pedestrians: PedestrianSource | null;
  private ambientMinutes = 0;
  private ambientCursor = 0;
  private boatMinutes = 0;
  private boatCursor = 0;
  private riverPolicy: RiverOperationsPolicy = {
    level: "normal",
    serviceFactor: 1,
    closed: false,
    reason: "常行",
  };

  constructor(
    town: TownWorld,
    options: TransportRuntimeOptions = {},
    transport?: TransportAssets,
    waterway?: WaterwayAssets,
    pedestrians: PedestrianSource | null = null,
  ) {
    const walk = buildWalkNetwork(town);
    this.transport = transport ?? buildTransportNetwork(town, walk);
    this.waterway = waterway ?? buildWaterwayNetwork(town);
    this.ports = buildPorts(this.transport, this.waterway);
    this.pedestrians = pedestrians;
    this.vehicles = new VehicleSystem(this.transport);
    this.boats = new BoatSystem(this.waterway, town);
    this.logistics = new LogisticsDispatcher({
      ports: this.ports,
      boats: this.boats,
      vehicles: this.vehicles,
      seed: town.config.seed,
      ambientDemand: options.ambientDemand ?? true,
    });
    this.traffic = new TrafficController(this.vehicles.graph, this.boats.bridges);
    this.vehicles.createFleet(options.vehicleCounts ?? DEFAULT_VEHICLE_COUNTS);
    this.boats.createFleet(options.boatCounts ?? DEFAULT_BOAT_COUNTS);
    this.logistics.seed();
  }

  get portValidation() {
    return validatePorts(this.ports, this.transport, this.waterway);
  }

  setIceCoverage(coverage: number): void {
    this.boats.setIceCoverage(coverage);
  }

  setRiverPolicy(policy: RiverOperationsPolicy): void {
    this.riverPolicy = policy;
    this.boats.setNavigationClosed(policy.closed);
  }

  advance(simMinutes: number, minute: number): void {
    if (simMinutes <= 0) return;
    let remaining = simMinutes;
    let cursor = minute - simMinutes;
    while (remaining > 1e-9) {
      const chunk = Math.min(CHUNK_MINUTES, remaining);
      cursor += chunk;
      this.traffic.update(this.vehicles.frames());
      this.vehicles.advance(chunk, {
        pedestrianCountAt: (x, z, radius) => countPedestrians(this.pedestrians, x, z, radius),
        narrowHold: (vehicleId) => this.traffic.narrowHold(vehicleId),
      });
      this.boats.advance(chunk, cursor);
      this.logistics.advance(chunk, cursor);
      this.dispatchAmbient(chunk);
      this.dispatchAmbientBoats(chunk);
      const bridgeWaiting = this.boats.agents.filter((agent) => agent.frame.waitingForBridge !== null).length;
      this.traffic.recordBridgeWait(bridgeWaiting);
      remaining -= chunk;
    }
  }

  /** Sends idle carts on empty hauls so streets keep a natural flow. */
  private dispatchAmbient(minutes: number): void {
    this.ambientMinutes += minutes;
    if (this.ambientMinutes < AMBIENT_INTERVAL_MINUTES) return;
    this.ambientMinutes = 0;
    const zones = this.transport.network.loadingZones;
    if (zones.length === 0) return;
    let sent = 0;
    for (const agent of this.vehicles.agents) {
      if (sent >= MAX_AMBIENT_DISPATCH) break;
      if (agent.hasRoute || agent.state() !== "idle") continue;
      this.ambientCursor = (this.ambientCursor + 1) % zones.length;
      const zone = zones[this.ambientCursor]!;
      if (this.vehicles.dispatch(agent.id, zone.id, null)) sent += 1;
    }
  }

  /** Small craft (passenger, pleasure, fishing) keep working the river too. */
  private dispatchAmbientBoats(minutes: number): void {
    if (this.riverPolicy.closed || this.riverPolicy.serviceFactor <= 0.01) return;
    this.boatMinutes += minutes * this.riverPolicy.serviceFactor;
    if (this.boatMinutes < AMBIENT_BOAT_MINUTES) return;
    this.boatMinutes = 0;
    const slots = this.waterway.network.slots;
    if (slots.length === 0) return;
    for (const agent of this.boats.agents) {
      if (agent.hasRoute) continue;
      if (agent.frame.preset.capacity >= 20) continue;
      if (agent.state !== "anchored" && agent.state !== "ready") continue;
      for (let step = 0; step < slots.length; step += 1) {
        this.boatCursor = (this.boatCursor + 1) % slots.length;
        const slot = slots[this.boatCursor]!;
        if (!this.boats.docks.isAvailableFor(slot.id, agent.id)) continue;
        if (!slot.allowedBoatTypes.includes(agent.frame.preset.type)) continue;
        if (slot.id === agent.frame.homeSlotId) continue;
        if (this.boats.dispatch(agent.id, slot.id, null)) return;
      }
    }
  }

  vehicleTransforms(): VehicleTransform[] {
    return this.vehicles.transforms();
  }

  boatTransforms(): BoatTransform[] {
    return this.boats.transforms();
  }

  logisticsStats(): LogisticsStats {
    return this.logistics.stats();
  }

  trafficStats(): TrafficStats {
    return this.traffic.stats(this.vehicles.frames());
  }

  portSummary(): PortSummary[] {
    const boatsByDock = new Map<string, string[]>();
    for (const agent of this.boats.agents) {
      const target = agent.frame.targetSlotId ?? agent.frame.homeSlotId;
      if (!target) continue;
      const slot = this.boats.slot(target);
      if (!slot) continue;
      const list = boatsByDock.get(slot.dockId) ?? [];
      if (agent.state !== "sailing" && agent.state !== "departing" && agent.state !== "approaching") list.push(agent.id);
      boatsByDock.set(slot.dockId, list);
    }
    const vehiclesByZone = new Map<string, string[]>();
    for (const agent of this.vehicles.agents) {
      const list = vehiclesByZone.get(agent.homeZoneId) ?? [];
      list.push(agent.id);
      vehiclesByZone.set(agent.homeZoneId, list);
    }
    return this.ports.facilities.map((facility: PortFacility) => {
      const inventory = this.logistics.inventory(facility.id);
      return {
        id: facility.id,
        kind: facility.kind,
        label: facility.label,
        storedWeight: Math.round(inventory.reduce((sum, stack) => sum + stack.weight, 0) * 100) / 100,
        stackCount: inventory.length,
        dockedBoatIds: facility.dockId ? boatsByDock.get(facility.dockId) ?? [] : [],
        vehicleIds: vehiclesByZone.get(facility.zoneId) ?? [],
      };
    });
  }

  summary(): TransportSummary {
    const network = this.transport.network;
    return {
      vehicles: this.vehicles.summary(),
      boats: this.boats.summary(),
      traffic: this.trafficStats(),
      logistics: this.logisticsStats(),
      ports: this.portSummary(),
      network: {
        nodes: network.nodes.length,
        edges: network.edges.length,
        loadingZones: network.loadingZones.length,
        narrowEdges: network.edges.filter((edge) => edge.isNarrow).length,
        bridgeEdges: network.edges.filter((edge) => edge.bridgeId !== undefined).length,
        waterwayNodes: this.waterway.network.nodes.length,
        waterwayEdges: this.waterway.network.edges.length,
        dockingSlots: this.waterway.network.slots.length,
      },
      bridges: this.boats.bridgeReport(),
    };
  }
}
