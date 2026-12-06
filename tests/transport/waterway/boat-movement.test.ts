import { describe, expect, it } from "vitest";
import { generateTown } from "../../../src/world/generation";
import { boatPreset } from "../../../src/world/boats/boat-presets";
import { buildWaterwayNetwork } from "../../../src/world/waterway/waterway-generator";
import { buildWaterwayGraph } from "../../../src/world/waterway/waterway-network";
import { buildBoatRoute, findBoatPath, type BoatPathSuccess } from "../../../src/simulation/boats/boat-navigation";
import { BoatAgent } from "../../../src/simulation/boats/boat-agent";

const town = generateTown({
  config: { seed: "little-town-001", width: 240, depth: 200, stylePreset: "northern-song-bianjing" },
});
const network = buildWaterwayNetwork(town).network;
const graph = buildWaterwayGraph(network);
const caochuan = boatPreset("caochuan");
const channelNodes = network.nodes.filter((node) => node.type === "channel").sort((a, b) => a.position.x - b.position.x);
const west = channelNodes[0]!;
const east = channelNodes[channelNodes.length - 1]!;

const found = findBoatPath(graph, caochuan, west.id, east.id);
if (!found.ok) throw new Error("fixture requires a navigable lane");
const path = found as BoatPathSuccess;

function routeOf(targetSlotId: string | null = null) {
  return {
    ...buildBoatRoute({
      boatId: "bt-move",
      startNodeId: west.id,
      targetNodeId: east.id,
      path,
      speed: caochuan.speed,
    }),
    targetSlotId,
  };
}

function newAgent(): BoatAgent {
  return new BoatAgent("bt-move", caochuan, null, path.points[0]!, 0);
}

describe("boat movement", () => {
  it("does not move without a route", () => {
    const agent = newAgent();
    expect(agent.state).toBe("anchored");
    expect(agent.advance(5)).toBe(0);
    expect(agent.frame.travelledDistance).toBe(0);
    expect(agent.frame.entity.currentSpeed).toBe(0);
  });

  it("sails at the preset speed and reports metres covered", () => {
    const agent = newAgent();
    const route = routeOf();
    agent.setRoute(route, null, null);
    expect(agent.state).toBe("departing");
    expect(agent.frame.entity.position).toEqual(path.points[0]);
    const metres = agent.advance(10);
    expect(metres).toBeCloseTo(caochuan.speed * 10, 6);
    expect(agent.frame.travelledDistance).toBeCloseTo(metres, 6);
    expect(agent.state).toBe("sailing");
    expect(agent.frame.entity.currentSpeed).toBeCloseTo(caochuan.speed, 6);
    expect(agent.frame.entity.position).not.toEqual(path.points[0]);
  });

  it("holds in place while a bridge is closed", () => {
    const agent = newAgent();
    agent.setRoute(routeOf(), null, null);
    const before = agent.frame.travelledDistance;
    expect(agent.advance(10, true)).toBe(0);
    expect(agent.frame.travelledDistance).toBeCloseTo(before, 6);
    expect(agent.frame.entity.currentSpeed).toBe(0);
  });

  it("ignores non-positive time steps", () => {
    const agent = newAgent();
    agent.setRoute(routeOf(), null, null);
    expect(agent.advance(0)).toBe(0);
    expect(agent.advance(-3)).toBe(0);
    expect(agent.frame.travelledDistance).toBe(0);
  });

  it("does not sail while loading", () => {
    const agent = newAgent();
    agent.setRoute(routeOf(), null, null);
    agent.setState("loading");
    expect(agent.advance(10)).toBe(0);
    expect(agent.frame.travelledDistance).toBe(0);
  });

  it("slows on the final approach to a berth", () => {
    const agent = newAgent();
    agent.setRoute(routeOf("ds-slot"), null, null);
    const step = agent.advance(0.001);
    expect(step).toBeGreaterThan(0);
    const remaining = path.distance - agent.frame.travelledDistance;
    expect(remaining).toBeGreaterThan(26);
    agent.advance(10);
    expect(agent.state).toBe("sailing");

    const tailor = newAgent();
    const shortRoute = { ...routeOf("ds-slot"), totalDistance: 20 };
    tailor.setRoute(shortRoute, "ds-slot", null);
    const metres = tailor.advance(1);
    expect(metres).toBeCloseTo(caochuan.speed * 0.55, 6);
    expect(tailor.state).toBe("approaching");
  });

  it("docks at the end of a berth route and arrives at the end of an open route", () => {
    const docking = newAgent();
    docking.setRoute(routeOf("ds-slot"), "ds-slot", null);
    docking.advance(path.distance / caochuan.speed + 1);
    expect(docking.frame.travelledDistance).toBeCloseTo(path.distance, 6);
    expect(docking.state).toBe("docking");
    expect(docking.frame.entity.position).toEqual(path.points[path.points.length - 1]);
    expect(docking.frame.entity.currentSpeed).toBe(0);
    expect(docking.hasRoute).toBe(false);

    const open = newAgent();
    open.setRoute(routeOf(null), null, null);
    open.advance(path.distance / caochuan.speed + 1);
    expect(open.state).toBe("arrived");
    expect(open.frame.entity.position).toEqual(path.points[path.points.length - 1]);
  });

  it("turns gradually towards the lane rather than snapping", () => {
    const agent = newAgent();
    agent.setRoute(routeOf(), null, null);
    agent.advance(0.05);
    const first = agent.frame.entity.heading;
    agent.advance(0.05);
    const second = agent.frame.entity.heading;
    expect(Math.abs(second - first)).toBeLessThanOrEqual(0.5 * 0.05 + 1e-9);
  });

  it("clears its route on request", () => {
    const agent = newAgent();
    agent.setRoute(routeOf(), null, null);
    agent.advance(5);
    agent.clearRoute();
    expect(agent.frame.route).toBeNull();
    expect(agent.frame.entity.currentSpeed).toBe(0);
    expect(agent.advance(5)).toBe(0);
  });
});
