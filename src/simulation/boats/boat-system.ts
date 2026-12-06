import type { WorldPoint3 } from "../../world/coordinates";
import type { TownWorld } from "../../world/types";
import type { RiverSystem } from "../../world/types/historical";
import type { WaterwayAssets, WaterwayGraph } from "../../world/waterway";
import { buildWaterwayGraph } from "../../world/waterway/waterway-network";
import { boatPreset, type BoatType } from "../../world/boats/boat-presets";
import { BoatBridgeScheduler } from "../bridge-navigation/boat-bridge-scheduler";
import { bridgeClearanceConfig } from "../bridge-navigation/bridge-clearance";
import { BoatAgent, type BridgePass } from "./boat-agent";
import {
  buildBoatRoute,
  buildCruiseRoute,
  findBoatPath,
  resetBoatRouteSequence,
} from "./boat-navigation";
import { inLaneAhead } from "./boat-following";
import { DockManager } from "../ports/dock-manager";
import {
  emptyBoatSummary,
  type BoatSummary,
  type BoatTransform,
} from "./boat-types";

export type BoatCounts = Partial<Record<BoatType, number>>;

export const DEFAULT_BOAT_COUNTS: BoatCounts = {
  caochuan: 3,
  freighter: 3,
  passenger: 2,
  combo: 1,
  pleasure: 1,
  fishing: 2,
};

export interface BoatSystemStats {
  pathRequests: number;
  crossings: number;
  mastLowerings: number;
  waitingMinutes: number;
}

export class BoatSystem {
  readonly agents: BoatAgent[] = [];
  readonly graph: WaterwayGraph;
  readonly bridges: BridgePass[] = [];
  readonly docks = new DockManager();
  readonly scheduler = new BoatBridgeScheduler();
  private readonly assets: WaterwayAssets;
  private readonly river: RiverSystem | undefined;
  private crossings = 0;
  private readonly bridgeCrossings = new Map<string, number>();
  private waitingMinutes = 0;
  private pathRequests = 0;
  private iceCoverage = 0;
  /** Ordinary departures are held while a festival closes the water. */
  private navigationClosed = false;

  constructor(assets: WaterwayAssets, town: TownWorld) {
    this.assets = assets;
    this.graph = buildWaterwayGraph(assets.network);
    this.river = town.river;
    for (const bridge of town.bridges ?? []) {
      if (!town.river) continue;
      this.bridges.push({ bridge, clearance: bridgeClearanceConfig(bridge, town.river) });
    }
    resetBoatRouteSequence();
  }

  get networkVersion(): string {
    return this.assets.network.version;
  }

  slots() {
    return this.assets.network.slots;
  }

  slot(slotId: string) {
    return this.assets.network.slots.find((candidate) => candidate.id === slotId) ?? null;
  }

  createFleet(counts: BoatCounts = DEFAULT_BOAT_COUNTS): void {
    const types = Object.keys(counts) as BoatType[];
    let index = 0;
    for (const type of types) {
      const count = counts[type] ?? 0;
      const preset = boatPreset(type);
      for (let i = 0; i < count; i += 1) {
        const candidates = this.assets.network.slots.filter((slot) => slot.allowedBoatTypes.includes(type));
        const slot = candidates[index % Math.max(1, candidates.length)] ?? this.assets.network.slots[0];
        const spawn = slot ? { ...slot.position } : { x: 0, y: 0, z: 0 };
        const agent = new BoatAgent(
          `bt-${String(index).padStart(3, "0")}`,
          preset,
          slot?.id ?? null,
          spawn,
          slot?.heading ?? 0,
        );
        agent.setState("anchored");
        if (slot) this.docks.occupy(slot.id, agent.id, 0);
        this.agents.push(agent);
        index += 1;
      }
    }
  }

  /** V1.2.3: ice slows hulls and closes the berth dispatcher as it thickens. */
  setIceCoverage(coverage: number): void {
    this.iceCoverage = Math.max(0, Math.min(1, coverage));
  }

  /**
   * A festival closure refuses new ordinary departures. Hulls already under way
   * are sent to their home berth through the real channel, never deleted, while
   * the race director's own boats keep their course; returnToHome stays allowed
   * so the course can always be cleared.
   */
  setNavigationClosed(closed: boolean): void {
    if (this.navigationClosed === closed) return;
    this.navigationClosed = closed;
    if (!closed) return;
    for (const agent of this.agents) {
      if (!agent.hasRoute) continue;
      if (agent.frame.taskId === "water-festival" || agent.frame.taskId === "return-home") continue;
      this.returnToHome(agent.id);
    }
  }

  agent(boatId: string): BoatAgent | undefined {
    return this.agents.find((candidate) => candidate.id === boatId);
  }

  /** Sends a boat to a berth; the boat undocks if it is currently moored. */
  dispatch(boatId: string, targetSlotId: string, taskId: string | null = null): boolean {
    return this.dispatchTo(boatId, targetSlotId, taskId, false);
  }

  private dispatchTo(boatId: string, targetSlotId: string, taskId: string | null, allowClosed: boolean): boolean {
    const agent = this.agent(boatId);
    const target = this.slot(targetSlotId);
    if (!agent || !target) return false;
    if (this.iceCoverage > 0.72) {
      agent.block("ice");
      return false;
    }
    if (this.navigationClosed && !allowClosed) {
      agent.block("river-closed");
      return false;
    }
    if (!this.docks.isAvailableFor(targetSlotId, boatId)) return false;
    const fromNode = this.currentNodeOf(agent);
    if (!fromNode) {
      agent.block("no-channel-node");
      return false;
    }
    this.pathRequests += 1;
    const path = findBoatPath(this.graph, agent.frame.preset, fromNode, target.nodeId);
    if (!path.ok) {
      agent.release("no-route:" + path.reason);
      return false;
    }
    const route = buildBoatRoute({
      boatId,
      startNodeId: fromNode,
      targetNodeId: target.nodeId,
      path,
      speed: agent.frame.preset.speed,
    });
    this.docks.release(boatId);
    if (!this.docks.reserve(targetSlotId, boatId)) {
      agent.release("berth-reserved");
      return false;
    }
    agent.setRoute(route, targetSlotId, taskId);
    return true;
  }

  /**
   * Sends one boat along an explicit lane (a festival race course). The boat has
   * to reach the lane on open water: a course on the far side of an arch is
   * refused instead of being teleported through it.
   */
  cruise(boatId: string, lane: readonly WorldPoint3[], taskId: string): boolean {
    const agent = this.agent(boatId);
    if (!agent || lane.length < 2) return false;
    if (this.iceCoverage > 0.72) {
      agent.block("ice");
      return false;
    }
    if (agent.frame.entity.currentCargo > 0) return false;
    const start = agent.frame.entity.position;
    const first = lane[0]!;
    if (this.crossesBridge(start, first)) {
      agent.release("cruise-blocked:bridge");
      return false;
    }
    const same = Math.hypot(start.x - first.x, start.y - first.y, start.z - first.z) < 0.2;
    const points: WorldPoint3[] = same ? lane.map((point) => ({ ...point })) : [{ ...start }, ...lane.map((point) => ({ ...point }))];
    this.docks.release(boatId);
    agent.setRoute(buildCruiseRoute(boatId, points, agent.frame.preset.speed), null, taskId);
    return true;
  }

  /** Sends a boat that finished a cruise back to the berth it was created at. */
  returnToHome(boatId: string): boolean {
    const agent = this.agent(boatId);
    const home = agent?.frame.homeSlotId;
    if (!agent || !home) return false;
    if (agent.frame.targetSlotId === home && agent.hasRoute) return true;
    return this.dispatchTo(boatId, home, "return-home", true);
  }

  /**
   * True when the straight line would carry the boat from one side of a bridge
   * to the other. The approach zone itself is not a barrier — a boat moored
   * inside it may leave on its own side — only the crossing is.
   */
  private crossesBridge(from: WorldPoint3, to: WorldPoint3): boolean {
    for (const pass of this.bridges) {
      const before = from.x - pass.bridge.center.x;
      const after = to.x - pass.bridge.center.x;
      if (before * after < 0) return true;
    }
    return false;
  }

  private currentNodeOf(agent: BoatAgent): string | null {
    const berth = this.docks.berthOf(agent.id);
    if (berth) {
      const slot = this.slot(berth.slotId);
      if (slot) return slot.nodeId;
    }
    return this.graph.nearestNode(agent.frame.entity.position)?.id ?? null;
  }

  advance(simMinutes: number, minute: number): void {
    if (simMinutes <= 0) return;
    const seconds = simMinutes * 60;
    const frames = this.agents.map((agent) => agent.frame);
    for (const agent of this.agents) {
      const hold = agent.updateBridge(seconds, minute, this.bridges, this.scheduler, this.river);
      if (hold) {
        this.waitingMinutes += simMinutes;
        if (agent.state === "waiting") continue;
      }

      const gap = inLaneAhead(agent, frames);
      const factor = gap < 8 ? (gap < 4 ? 0.15 : 0.45) : 1;
      const iceFactor = 1 - 0.65 * this.iceCoverage;
      agent.advance(seconds * factor * iceFactor);
      const target = agent.frame.targetSlotId ? this.slot(agent.frame.targetSlotId) : null;
      if (target && (agent.state === "docking" || agent.state === "arrived")) {
        if (agent.berth(target.position, target.heading, seconds, target.berth.approachDirection)) {
          this.docks.occupy(target.id, agent.id, minute);
          for (const bridgeId of agent.frame.bridgePassed) {
            this.bridgeCrossings.set(bridgeId, (this.bridgeCrossings.get(bridgeId) ?? 0) + 1);
            this.crossings += 1;
            this.scheduler.release(bridgeId, agent.id);
          }
          agent.frame.bridgePassed = [];
          agent.mastController.request(true);
          agent.setState(agent.frame.entity.currentCargo > 0 ? "unloading" : "loading");
        }
      }
    }
    this.scheduler.prune(new Set(this.agents.map((agent) => agent.id)));
  }

  /** Called by the port layer when a loading/unloading cycle finishes. */
  finishBerth(boatId: string): void {
    const agent = this.agent(boatId);
    if (!agent) return;
    agent.setState("ready");
  }

  udock(boatId: string): void {
    const agent = this.agent(boatId);
    if (!agent) return;
    this.docks.release(boatId);
    agent.setState("ready");
  }

  transforms(): BoatTransform[] {
    return this.agents.map((agent) => agent.transform());
  }

  summary(): BoatSummary {
    const summary = emptyBoatSummary();
    let speedSum = 0;
    for (const agent of this.agents) {
      summary.total += 1;
      speedSum += agent.frame.entity.currentSpeed;
      switch (agent.state) {
        case "sailing":
        case "approaching":
        case "departing":
          summary.sailing += 1;
          break;
        case "waiting":
          summary.waiting += 1;
          break;
        case "unloading":
        case "loading":
          summary.unloading += 1;
          break;
        case "blocked":
          summary.blocked += 1;
          break;
        default:
          summary.docked += 1;
      }
    }
    summary.averageSpeed = summary.total === 0 ? 0 : Math.round((speedSum / summary.total) * 100) / 100;
    return summary;
  }

  stats(): BoatSystemStats {
    return {
      pathRequests: this.pathRequests,
      crossings: this.crossings,
      mastLowerings: this.agents.reduce((sum, agent) => sum + agent.mastLowerings, 0),
      waitingMinutes: Math.round(this.waitingMinutes * 10) / 10,
    };
  }

  bridgeReport() {
    return this.bridges.map((pass) => ({
      bridgeId: pass.bridge.id,
      name: pass.bridge.name,
      openingWidth: pass.clearance.openingWidth,
      openingHeight: pass.clearance.openingHeight,
      deckCrownY: pass.clearance.deckCrownY,
      deckUndersideY: pass.clearance.deckUndersideY,
      holder: this.scheduler.holder(pass.bridge.id),
      crossings: this.bridgeCrossings.get(pass.bridge.id) ?? 0,
    }));
  }
}
