import { describe, expect, it } from "vitest";
import { generateTown } from "../../../src/world/generation";
import { boatPreset } from "../../../src/world/boats/boat-presets";
import { buildWaterwayNetwork } from "../../../src/world/waterway/waterway-generator";
import { buildWaterwayGraph } from "../../../src/world/waterway/waterway-network";
import { bridgeClearanceConfig, needsMastLowering } from "../../../src/simulation/bridge-navigation/bridge-clearance";
import { BoatBridgeScheduler } from "../../../src/simulation/bridge-navigation/boat-bridge-scheduler";
import { isInBridgeZone, isPastBridge, isUnderArch } from "../../../src/simulation/bridge-navigation/bridge-traffic-zone";
import { BoatAgent, type BridgePass } from "../../../src/simulation/boats/boat-agent";
import { buildBoatRoute, findBoatPath } from "../../../src/simulation/boats/boat-navigation";

const town = generateTown({
  config: { seed: "little-town-001", width: 240, depth: 200, stylePreset: "northern-song-bianjing" },
});
const bridges = town.bridges!;
const river = town.river!;

const network = buildWaterwayNetwork(town).network;
const graph = buildWaterwayGraph(network);
const caochuan = boatPreset("caochuan");
const passes: BridgePass[] = bridges.map((bridge) => ({
  bridge,
  clearance: bridgeClearanceConfig(bridge, river),
}));
const channelNodes = network.nodes.filter((node) => node.type === "channel").sort((a, b) => a.position.x - b.position.x);
const west = channelNodes[0]!;
const east = channelNodes[channelNodes.length - 1]!;
const path = findBoatPath(graph, caochuan, west.id, east.id);
if (!path.ok) throw new Error("fixture requires a navigable lane");

describe("bridge reservations", () => {
  it("lets one boat hold the arch", () => {
    const scheduler = new BoatBridgeScheduler(4);
    expect(scheduler.activeCount).toBe(0);
    expect(scheduler.canEnter("b1", "bt-1", 10)).toBe(true);
    expect(scheduler.holder("b1")).toBeNull();
    scheduler.enter("b1", "bt-1", 10);
    expect(scheduler.holder("b1")).toBe("bt-1");
    expect(scheduler.activeCount).toBe(1);
    expect(scheduler.canEnter("b1", "bt-1", 10), "same boat").toBe(true);
    expect(scheduler.canEnter("b1", "bt-2", 11)).toBe(false);
  });

  it("expires a stale hold", () => {
    const scheduler = new BoatBridgeScheduler(4);
    scheduler.enter("b1", "bt-1", 10);
    expect(scheduler.canEnter("b1", "bt-2", 13.9)).toBe(false);
    expect(scheduler.canEnter("b1", "bt-2", 14)).toBe(true);
    scheduler.enter("b1", "bt-2", 14, 2);
    expect(scheduler.canEnter("b1", "bt-1", 15.9)).toBe(false);
    expect(scheduler.canEnter("b1", "bt-1", 16)).toBe(true);
  });

  it("only releases for the holder", () => {
    const scheduler = new BoatBridgeScheduler(4);
    scheduler.enter("b1", "bt-1", 0);
    scheduler.release("b1", "bt-2");
    expect(scheduler.holder("b1")).toBe("bt-1");
    scheduler.release("b1", "bt-1");
    expect(scheduler.holder("b1")).toBeNull();
    scheduler.release("b1", "bt-1");
    expect(scheduler.activeCount).toBe(0);
  });

  it("prunes boats that vanished", () => {
    const scheduler = new BoatBridgeScheduler(4);
    scheduler.enter("b1", "bt-1", 0);
    scheduler.enter("b2", "bt-2", 0);
    expect(scheduler.prune(new Set(["bt-1"]))).toBe(1);
    expect(scheduler.holder("b1")).toBe("bt-1");
    expect(scheduler.holder("b2")).toBeNull();
    expect(scheduler.prune(new Set())).toBe(1);
    expect(scheduler.activeCount).toBe(0);
  });
});

describe("bridge traffic zones", () => {
  it("locates the boat against the arch", () => {
    const pass = passes[0]!;
    const { bridge, clearance } = pass;
    const centre = { x: bridge.center.x, z: bridge.center.z };
    expect(isInBridgeZone(centre, bridge, clearance, 6)).toBe(true);
    expect(isUnderArch(centre, bridge, clearance)).toBe(true);
    expect(isInBridgeZone({ x: centre.x + clearance.approachDistance + 20, z: centre.z }, bridge, clearance, 6)).toBe(false);
    expect(isUnderArch({ x: centre.x + clearance.openingWidth, z: centre.z }, bridge, clearance)).toBe(false);
    expect(isPastBridge({ x: centre.x + clearance.openingWidth, z: centre.z }, bridge, clearance, 1)).toBe(true);
    expect(isPastBridge({ x: centre.x - clearance.openingWidth, z: centre.z }, bridge, clearance, 1)).toBe(false);
    expect(isPastBridge({ x: centre.x - clearance.openingWidth, z: centre.z }, bridge, clearance, -1)).toBe(true);
  });

  it("asks the tall boat to lower its mast", () => {
    expect(needsMastLowering(caochuan.mastHeight, passes[0]!.clearance)).toBe(true);
    expect(needsMastLowering(3, { ...passes[0]!.clearance, openingHeight: 2 })).toBe(true);
  });
});

describe("crossing the river under a bridge", () => {
  it("lowers the mast, takes the arch and releases it", () => {
    const scheduler = new BoatBridgeScheduler(4);
    const agent = new BoatAgent("bt-cross", caochuan, null, path.points[0]!, 0);
    const route = buildBoatRoute({
      boatId: "bt-cross",
      startNodeId: west.id,
      targetNodeId: east.id,
      path,
      speed: caochuan.speed,
    });
    agent.setRoute(route, null, null);

    let minute = 300;
    let holds = 0;
    let sawWaiting = false;
    let sawLowering = false;
    let sawReservation = false;
    let sawCrossing = false;
    let enteredWithMastUp = false;
    let loops = 0;
    while (loops < 3000 && agent.state !== "arrived") {
      const hold = agent.updateBridge(0.5, minute, passes, scheduler, river);
      if (hold) holds += 1;
      else agent.advance(0.5);
      if (agent.state === "waiting") sawWaiting = true;
      if (agent.frame.mast.state !== "raised") sawLowering = true;
      if (scheduler.activeCount > 0) {
        sawReservation = true;
        if (agent.frame.mast.extension > 0.02) enteredWithMastUp = true;
      }
      if (agent.frame.bridgePassed.length > 0) sawCrossing = true;
      minute += 0.5 / 60;
      loops += 1;
    }

    expect(holds, "the boat waits for the mast or the arch").toBeGreaterThan(0);
    expect(sawWaiting).toBe(true);
    expect(sawLowering).toBe(true);
    expect(sawReservation).toBe(true);
    expect(sawCrossing).toBe(true);
    expect(enteredWithMastUp, "never takes the arch with the mast up").toBe(false);
    expect(agent.mastLowerings).toBeGreaterThanOrEqual(1);
    expect(agent.state).toBe("arrived");
    expect(agent.frame.entity.position).toEqual(path.points[path.points.length - 1]);
    expect(scheduler.activeCount, "all reservations released").toBe(0);
    expect(agent.frame.waitingForBridge).toBeNull();
  });

  it("waits for another boat already in the arch", () => {
    const scheduler = new BoatBridgeScheduler(4);
    const pass = passes[0]!;
    const underArch = {
      x: pass.bridge.center.x,
      y: 0,
      z: pass.bridge.center.z,
    };
    scheduler.enter(pass.bridge.id, "bt-other", 10, 30);
    const agent = new BoatAgent("bt-wait", caochuan, null, underArch, 0);
    agent.setRoute(
      buildBoatRoute({ boatId: "bt-wait", startNodeId: west.id, targetNodeId: east.id, path, speed: caochuan.speed }),
      null,
      null,
    );
    agent.frame.entity.position = { ...underArch };
    agent.mastController.request(false);
    agent.mastController.advance(caochuan.loweringSeconds);
    const hold = agent.updateBridge(0.1, 11, passes, scheduler, river);
    expect(hold).toBe(true);
    expect(agent.state).toBe("waiting");
    expect(agent.frame.waitingForBridge).toBe(pass.bridge.name);
    expect(scheduler.holder(pass.bridge.id)).toBe("bt-other");
    expect(agent.advance(1, hold), "a held boat does not move").toBe(0);
    expect(agent.frame.travelledDistance).toBe(0);
    expect(agent.frame.entity.currentSpeed).toBe(0);
  });
});
