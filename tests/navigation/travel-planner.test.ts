import { describe, expect, it } from "vitest";
import { generateTown } from "../../src/world/generation";
import { buildWalkGraph } from "../../src/world/navigation/walk-network";
import { buildWalkNetwork } from "../../src/world/navigation/walk-network-generator";
import { astar } from "../../src/simulation/navigation/astar";
import { createPathQuery } from "../../src/simulation/navigation/path-query";
import { planTravel, type TravelPlanInput } from "../../src/simulation/resident-travel/travel-planner";
import { wrapMinute, type TravelPlanResult } from "../../src/simulation/resident-travel/travel-types";

const town = generateTown({
  config: { seed: "little-town-001", width: 240, depth: 200, stylePreset: "northern-song-bianjing" },
});
const assets = buildWalkNetwork(town);
const graph = buildWalkGraph(assets.network);
const fromNodeId = assets.entrances[0].connectedWalkNodeId;
const toNodeId = assets.entrances[assets.entrances.length - 1].connectedWalkNodeId;
const route = astar(graph, fromNodeId, toNodeId);
if (!route.ok) throw new Error("fixture route must exist");
const routeDistance = route.totalDistance;

function input(overrides: Partial<TravelPlanInput> = {}): TravelPlanInput {
  return {
    residentId: "res-0001",
    fromLocationId: "loc-home",
    toLocationId: "loc-market",
    fromNodeId,
    toNodeId,
    activity: "shopping",
    targetMinuteOfDay: 480,
    nowMinuteOfDay: 400,
    speed: 1.2,
    ...overrides,
  };
}

function planned(result: TravelPlanResult): TravelPlanResult & { ok: true } {
  if (!result.ok) throw new Error("expected a plan but got failure reason " + result.reason);
  return result;
}

describe("resident travel planner", () => {
  it("builds a plan with the route and identities", () => {
    const query = createPathQuery(graph);
    const plan = planned(planTravel(input(), query)).plan;
    expect(plan.residentId, "resident").toBe("res-0001");
    expect(plan.fromLocationId, "from").toBe("loc-home");
    expect(plan.toLocationId, "to").toBe("loc-market");
    expect(plan.activity, "activity").toBe("shopping");
    expect(plan.path.totalDistance, "route distance").toBeCloseTo(routeDistance, 9);
    expect(plan.path.points.length, "route points").toBeGreaterThanOrEqual(2);
    expect(plan.travelSeconds, "travel seconds").toBeCloseTo(plan.path.totalDistance / 1.2, 9);
  });

  it("departs exactly the travel time before the target", () => {
    const query = createPathQuery(graph);
    const plan = planned(planTravel(input(), query)).plan;
    const expected = wrapMinute(480 - plan.travelSeconds / 60);
    expect(plan.departureMinuteOfDay, "departure minute").toBeCloseTo(expected, 9);
    expect(plan.targetMinuteOfDay, "target minute").toBe(480);
    expect(plan.departureMinuteOfDay, "departure below target").toBeLessThan(480);
  });

  it("wraps the departure across midnight when the walk is long", () => {
    const query = createPathQuery(graph);
    const plan = planned(planTravel(input({ targetMinuteOfDay: 5, speed: 0.05 }), query)).plan;
    expect(plan.travelSeconds, "long walk").toBeGreaterThan(1000);
    const expected = wrapMinute(5 - plan.travelSeconds / 60);
    expect(plan.departureMinuteOfDay, "wrapped departure").toBeCloseTo(expected, 9);
    expect(plan.departureMinuteOfDay, "departure stays in day range").toBeGreaterThanOrEqual(0);
    expect(plan.departureMinuteOfDay, "departure stays in day range").toBeLessThan(1440);
    expect(plan.departureMinuteOfDay, "departure wrapped past 20:00").toBeGreaterThan(1200);
  });

  it("wraps minutes into the day range", () => {
    expect(wrapMinute(0), "midnight").toBe(0);
    expect(wrapMinute(720), "noon").toBe(720);
    expect(wrapMinute(1440), "full day").toBe(0);
    expect(wrapMinute(1441), "one past midnight").toBe(1);
    expect(wrapMinute(-1), "one before midnight").toBe(1439);
    expect(wrapMinute(-1441), "two days back").toBe(1439);
  });

  it("flags a departure that is already late", () => {
    const query = createPathQuery(graph);
    const latePlan = planned(planTravel(input({ nowMinuteOfDay: 479.5 }), query)).plan;
    expect(latePlan.travelSeconds / 60, "walk longer than the remaining window").toBeGreaterThan(0.5);
    expect(latePlan.late, "late flag set").toBe(true);
    const onTime = planned(planTravel(input({ nowMinuteOfDay: 400 }), query)).plan;
    expect(onTime.late, "late flag clear").toBe(false);
  });

  it("returns a failure without a plan when the path is missing", () => {
    const query = createPathQuery(graph);
    const missingStart = planTravel(input({ fromNodeId: "wn-missing" }), query);
    expect(missingStart.ok, "missing start").toBe(false);
    if (!missingStart.ok) {
      expect(missingStart.reason, "missing start reason").toBe("unknown-start");
      expect(missingStart.residentId, "resident echoed").toBe("res-0001");
      expect(missingStart.fromLocationId, "from echoed").toBe("loc-home");
      expect(missingStart.toLocationId, "to echoed").toBe("loc-market");
    }
    expect("plan" in missingStart, "no plan on failure").toBe(false);
    const missingTarget = planTravel(input({ toNodeId: "wn-missing" }), query);
    expect(missingTarget.ok, "missing target").toBe(false);
    if (!missingTarget.ok) {
      expect(missingTarget.reason, "missing target reason").toBe("unknown-target");
    }
    expect("plan" in missingTarget, "no plan on target failure").toBe(false);
  });

  it("reuses the query cache for repeated asks", () => {
    const query = createPathQuery(graph);
    const first = planned(planTravel(input(), query)).plan;
    const second = planned(planTravel(input(), query)).plan;
    expect(second.departureMinuteOfDay, "same departure").toBe(first.departureMinuteOfDay);
    expect(query.getStats().computed, "computed once").toBe(1);
    expect(query.getStats().hits, "second ask cached").toBe(1);
    expect(query.getCacheSize(), "cache size").toBe(1);
  });
});
