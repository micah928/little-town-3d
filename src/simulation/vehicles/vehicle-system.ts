import { buildTransportGraph, type TransportGraph } from "../../world/transport/transport-network";
import type { TransportAssets, VehicleType } from "../../world/transport/transport-types";
import { vehiclePreset } from "../../world/vehicles/vehicle-presets";
import { VehiclePathCache, vehicleCacheKey } from "../vehicle-navigation/vehicle-path-cache";
import { findVehiclePath } from "../vehicle-navigation/vehicle-pathfinder";
import { buildVehicleRoute, resetVehicleRouteSequence, type VehicleRoute } from "../vehicle-navigation/vehicle-route-builder";
import { VehicleAgent } from "./vehicle-agent";
import { gapAheadOf } from "./vehicle-following";
import {
  emptyVehicleSummary,
  type VehicleFrame,
  type VehicleSummary,
  type VehicleTransform,
} from "./vehicle-types";

export type VehicleCounts = Partial<Record<VehicleType, number>>;

export const DEFAULT_VEHICLE_COUNTS: VehicleCounts = {
  wheelbarrow: 6,
  hand_cart: 4,
  mule_cart: 4,
  horse_cart: 3,
  ox_cart: 2,
  camel_caravan: 1,
  sedan_chair: 2,
};

export interface VehicleAdvanceHooks {
  /** Pedestrians in front of this probe point (vehicles yield to them). */
  pedestrianCountAt: (x: number, z: number, radius: number) => number;
  /** True while another vehicle holds a narrow lane this agent wants. */
  narrowHold: (vehicleId: string) => boolean;
}

export interface VehicleSystemStats {
  pathRequests: number;
  cacheHits: number;
  cacheHitRate: number;
  averageComputeMs: number;
}

export class VehicleSystem {
  readonly agents: VehicleAgent[] = [];
  readonly graph: TransportGraph;
  private readonly assets: TransportAssets;
  private readonly cache = new VehiclePathCache();
  private readonly paths = new Map<string, VehicleRoute>();
  private pathRequests = 0;

  constructor(assets: TransportAssets) {
    this.assets = assets;
    this.graph = buildTransportGraph(assets.network);
    resetVehicleRouteSequence();
  }

  get networkVersion(): string {
    return this.assets.network.version;
  }

  createFleet(counts: VehicleCounts = DEFAULT_VEHICLE_COUNTS): void {
    const zones = [...this.assets.network.loadingZones].sort((a, b) => a.id.localeCompare(b.id));
    if (zones.length === 0) return;
    const types = Object.keys(counts) as VehicleType[];
    let index = 0;
    for (const type of types) {
      const count = counts[type] ?? 0;
      // A cart parked at a yard it cannot drive out of is a dead vehicle, so
      // only yards whose spur accepts this type may host it.
      const adjacency = this.graph.adjacencyFor(type);
      const reachable = zones.filter((zone) => (adjacency.get(zone.nodeId)?.length ?? 0) > 0);
      if (reachable.length === 0) continue;
      for (let i = 0; i < count; i += 1) {
        const zone = reachable[i % reachable.length]!;
        const preset = vehiclePreset(type);
        const offset = 0.9 + (index % 3) * 0.6;
        const spawn = {
          x: zone.position.x + Math.cos(index * 1.7) * offset,
          y: zone.position.y,
          z: zone.position.z + Math.sin(index * 1.7) * offset,
        };
        const agent = new VehicleAgent(`vh-${String(index).padStart(4, "0")}`, preset, zone.id, spawn);
        agent.frame.crewIds = campCrew(`${agent.id}:crew`, preset.crew);
        this.agents.push(agent);
        index += 1;
      }
    }
  }

  zone(zoneId: string) {
    return this.assets.network.loadingZones.find((zone) => zone.id === zoneId || zone.ownerId === zoneId) ?? null;
  }

  /** Plans (and caches) a route between two loading zones. */
  planRoute(vehicleId: string, targetZoneId: string): VehicleRoute | null {
    const agent = this.agents.find((candidate) => candidate.id === vehicleId);
    if (!agent) return null;
    const from = this.zone(agent.homeZoneId);
    const to = this.zone(targetZoneId);
    if (!from || !to) return null;
    this.pathRequests += 1;
    const key = vehicleCacheKey({
      networkVersion: this.networkVersion,
      type: agent.frame.entity.type,
      width: agent.frame.entity.width,
      length: agent.frame.entity.length,
      fromNodeId: from.nodeId,
      toNodeId: to.nodeId,
    });
    const cached = this.cache.get(key);
    if (cached) {
      return buildVehicleRoute({
        vehicleId,
        vehicleType: agent.frame.entity.type,
        startLocationId: from.ownerId,
        targetLocationId: to.ownerId,
        startNodeId: from.nodeId,
        targetNodeId: to.nodeId,
        path: cached,
        speed: agent.frame.entity.maxSpeed,
      });
    }
    const started = performance.now();
    const result = findVehiclePath(this.graph, {
      type: agent.frame.entity.type,
      fromNodeId: from.nodeId,
      toNodeId: to.nodeId,
      width: agent.frame.entity.width,
      length: agent.frame.entity.length,
    });
    this.cache.recordCompute(performance.now() - started);
    if (!result.ok) {
      agent.release("no-route:" + result.reason);
      return null;
    }
    this.cache.set(key, result.path);
    return buildVehicleRoute({
      vehicleId,
      vehicleType: agent.frame.entity.type,
      startLocationId: from.ownerId,
      targetLocationId: to.ownerId,
      startNodeId: from.nodeId,
      targetNodeId: to.nodeId,
      path: result.path,
      speed: agent.frame.entity.maxSpeed,
    });
  }

  /** Sends a vehicle to a zone. Returns the route it drives, or null. */
  dispatch(vehicleId: string, targetZoneId: string, taskId: string | null): VehicleRoute | null {
    const agent = this.agents.find((candidate) => candidate.id === vehicleId);
    if (!agent) return null;
    const route = this.planRoute(vehicleId, targetZoneId);
    if (!route) return null;
    let speedCap = agent.frame.entity.maxSpeed;
    for (const edgeId of route.edgeIds) {
      const edge = this.graph.edgeById.get(edgeId);
      if (edge) speedCap = Math.min(speedCap, edge.maxSpeed);
    }
    agent.assignRoute(route, taskId, speedCap);
    this.paths.set(route.id, route);
    return route;
  }

  routeOf(vehicleId: string): VehicleRoute | null {
    const agent = this.agents.find((candidate) => candidate.id === vehicleId);
    const routeId = agent?.frame.entity.routeId;
    if (!routeId) return null;
    return this.paths.get(routeId) ?? null;
  }

  frames(): VehicleFrame[] {
    return this.agents.map((agent) => agent.frame);
  }

  advance(simMinutes: number, hooks: VehicleAdvanceHooks): void {
    if (simMinutes <= 0) return;
    const seconds = simMinutes * 60;
    const frames = this.frames();
    for (const agent of this.agents) {
      // An empty (ambient) trip ends at the yard it reached, so the next
      // dispatch starts from there instead of teleporting back home.
      if (agent.frame.taskId === null && agent.frame.entity.movementState === "arrived") {
        const targetNodeId = agent.frame.route?.targetNodeId;
        const yard = targetNodeId
          ? this.assets.network.loadingZones.find((zone) => zone.nodeId === targetNodeId)
          : undefined;
        if (yard) agent.setHomeZone(yard.id);
        agent.clearRoute();
      }
      if (!agent.hasRoute) continue;
      const frame = agent.frame;
      const heading = frame.entity.rotation;
      const aheadX = frame.entity.position.x + Math.sin(heading) * (frame.entity.length * 0.5 + 1.4);
      const aheadZ = frame.entity.position.z + Math.cos(heading) * (frame.entity.length * 0.5 + 1.4);
      const pedestrianAhead = hooks.pedestrianCountAt(aheadX, aheadZ, 2.6);
      const gapAhead = gapAheadOf(frame, frames);
      agent.advance(seconds, { pedestrianAhead, gapAhead, waitingForPass: hooks.narrowHold(agent.id) });
    }
  }

  transforms(): VehicleTransform[] {
    return this.agents.map((agent) => {
      const preset = vehiclePreset(agent.frame.entity.type);
      return {
        vehicleId: agent.id,
        type: agent.frame.entity.type,
        position: { ...agent.frame.entity.position },
        rotation: agent.frame.entity.rotation,
        speed: agent.frame.entity.speed,
        wheelAngle: agent.frame.wheelAngle,
        movementState: agent.frame.entity.movementState,
        load: agent.frame.entity.currentLoad,
        capacity: agent.frame.entity.capacity,
        crew: preset.crew,
        animals: preset.animals,
        hasRoute: agent.hasRoute,
      };
    });
  }

  summary(): VehicleSummary {
    const summary = emptyVehicleSummary();
    let speedSum = 0;
    for (const agent of this.agents) {
      summary.total += 1;
      speedSum += agent.frame.entity.speed;
      summary.totalDistance += agent.frame.travelledDistance;
      switch (agent.state()) {
        case "moving":
        case "turning":
        case "slowing":
          summary.moving += 1;
          break;
        case "waiting":
          summary.waiting += 1;
          break;
        case "loading":
        case "unloading":
          summary.loading += 1;
          break;
        case "blocked":
          summary.blocked += 1;
          break;
        default:
          summary.idle += 1;
      }
    }
    summary.averageSpeed = summary.total === 0 ? 0 : Math.round((speedSum / summary.total) * 100) / 100;
    return summary;
  }

  stats(): VehicleSystemStats {
    const cacheStats = this.cache.getStats();
    return {
      pathRequests: this.pathRequests,
      cacheHits: cacheStats.hits,
      cacheHitRate: Math.round(this.cache.hitRate() * 1000) / 1000,
      averageComputeMs: Math.round(cacheStats.averageComputeMs * 1000) / 1000,
    };
  }
}

function campCrew(seed: string, count: number): string[] {
  const crew: string[] = [];
  for (let i = 0; i < count; i += 1) crew.push(`crew:${seed}:${i}`);
  return crew;
}
