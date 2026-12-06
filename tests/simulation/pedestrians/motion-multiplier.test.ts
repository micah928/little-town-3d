import { describe, expect, it } from "vitest";
import { PedestrianAgent } from "../../../src/simulation/pedestrians/pedestrian-agent";
import { crowdSpeedFactor } from "../../../src/simulation/pedestrians/pedestrian-crowd-control";
import {
  DEFAULT_PEDESTRIAN_MOTION,
  effectiveWalkSpeed,
  movementMultiplierOf,
  speedBreakdown,
} from "../../../src/simulation/pedestrians/pedestrian-motion";
import { PedestrianSpatialGrid } from "../../../src/simulation/pedestrians/pedestrian-spatial-grid";
import {
  WALK_SPEEDS,
  type CharacterPreset,
} from "../../../src/simulation/pedestrians/pedestrian-types";
import { buildNavigationPath } from "../../../src/simulation/navigation/route-builder";
import { emptyCacheStats, type NavigationPath, type PathSuccess } from "../../../src/simulation/navigation/pathfinding-types";
import type { PathQuery } from "../../../src/simulation/navigation/path-query";
import { planTravel } from "../../../src/simulation/resident-travel/travel-planner";
import { initializeTownSimulation } from "../../../src/simulation/initialize-town-simulation";
import { cityConfig } from "../../../src/world/city-scale";
import { generateTown } from "../../../src/world/generation";
import type { WorldPoint3 } from "../../../src/world/coordinates";

const ORIGIN: WorldPoint3 = { x: 0, y: 0, z: 0 };
const ROUTE: PathSuccess = {
  ok: true,
  nodeIds: ["n0", "n1"],
  edgeIds: ["e0"],
  points: [{ x: 0, y: 0, z: 0 }, { x: 120, y: 0, z: 0 }],
  totalDistance: 120,
  cost: 120,
};

function pathAt(speed: number, residentId = "r-1"): NavigationPath {
  return buildNavigationPath(ROUTE, {
    residentId,
    startLocationId: "home",
    targetLocationId: "shop",
    speed,
  });
}

function fixedQuery(): PathQuery {
  return {
    find: () => ROUTE,
    getStats: () => emptyCacheStats(),
    getCacheSize: () => 0,
    clear: () => undefined,
  };
}

function agentFor(residentId: string, preset: CharacterPreset): PedestrianAgent {
  return new PedestrianAgent(residentId, preset, WALK_SPEEDS[preset], DEFAULT_PEDESTRIAN_MOTION, "home", ORIGIN);
}

describe("A 空旷街道：全局 0.5 修正", () => {
  it("每个行人类别都正好减半，其中搬运 0.8→0.4、孩童 0.9→0.45", () => {
    for (const preset of Object.keys(WALK_SPEEDS) as CharacterPreset[]) {
      const base = WALK_SPEEDS[preset];
      expect(effectiveWalkSpeed(base, DEFAULT_PEDESTRIAN_MOTION), preset).toBeCloseTo(base * 0.5, 12);
    }
    expect(effectiveWalkSpeed(WALK_SPEEDS.porter, DEFAULT_PEDESTRIAN_MOTION)).toBeCloseTo(0.4, 12);
    expect(effectiveWalkSpeed(WALK_SPEEDS.child, DEFAULT_PEDESTRIAN_MOTION)).toBeCloseTo(0.45, 12);
    expect(effectiveWalkSpeed(WALK_SPEEDS.resident, DEFAULT_PEDESTRIAN_MOTION)).toBeCloseTo(0.6, 12);
  });

  it("修正关闭时完全回到原始步速，且各项因子的乘积与 effectiveWalkSpeed 一致", () => {
    const off = { enabled: false, movementMultiplier: 0.5 };
    expect(movementMultiplierOf(off)).toBe(1);
    expect(effectiveWalkSpeed(1.2, off)).toBeCloseTo(1.2, 12);
    expect(effectiveWalkSpeed(1.2, off, 1, 0.82)).toBeCloseTo(0.984, 12);

    const breakdown = speedBreakdown(1.2, DEFAULT_PEDESTRIAN_MOTION, 1, 0.82);
    expect(breakdown.baseSpeed).toBe(1.2);
    expect(breakdown.movementMultiplier).toBe(0.5);
    expect(breakdown.crowdFactor).toBe(1);
    expect(breakdown.weatherFactor).toBe(0.82);
    expect(breakdown.effectiveSpeed).toBeCloseTo(1.2 * 0.5 * 1 * 0.82, 12);
    expect(breakdown.effectiveSpeed).toBeCloseTo(effectiveWalkSpeed(1.2, DEFAULT_PEDESTRIAN_MOTION, 1, 0.82), 12);
  });

  it("空街的拥挤系数是 1，不会在 0.5 之外再踩一脚", () => {
    const grid = new PedestrianSpatialGrid(8);
    grid.insert({ residentId: "solo", position: ORIGIN });
    expect(crowdSpeedFactor(grid, ORIGIN, "solo")).toBe(1);
    expect(effectiveWalkSpeed(1.2, DEFAULT_PEDESTRIAN_MOTION, 1)).toBeCloseTo(0.6, 12);
  });
});

describe("B 商业街拥挤：拥挤系数只乘一次", () => {
  function crowdFor(neighbours: number): number {
    const grid = new PedestrianSpatialGrid(8);
    grid.insert({ residentId: "walker", position: ORIGIN });
    for (let i = 0; i < neighbours; i++) {
      grid.insert({ residentId: `neighbour-${i}`, position: { x: 0.4 * i, y: 0, z: 0 } });
    }
    return crowdSpeedFactor(grid, ORIGIN, "walker");
  }

  it("五个人挤在一起时 0.6 × 0.55 = 0.33，而不是再乘一次", () => {
    const crowd = crowdFor(5);
    expect(crowd).toBe(0.55);
    expect(effectiveWalkSpeed(1.2, DEFAULT_PEDESTRIAN_MOTION, crowd)).toBeCloseTo(0.6 * 0.55, 12);
    expect(effectiveWalkSpeed(1.2, DEFAULT_PEDESTRIAN_MOTION, crowd)).not.toBeCloseTo(0.6 * crowd * crowd, 6);
  });

  it("三人和一人的拥挤档位分别是 0.75 与 0.9", () => {
    expect(crowdFor(3)).toBe(0.75);
    expect(crowdFor(1)).toBe(0.9);
    expect(effectiveWalkSpeed(1.2, DEFAULT_PEDESTRIAN_MOTION, crowdFor(3))).toBeCloseTo(0.45, 12);
    expect(effectiveWalkSpeed(1.2, DEFAULT_PEDESTRIAN_MOTION, crowdFor(1))).toBeCloseTo(0.54, 12);
  });
});

describe("C 搬运：porter 0.8→0.4 且 ETA 用实际速度", () => {
  it("代理同时保留原始与实际速度，路径 ETA 按 0.4 m/s 计算", () => {
    const porter = agentFor("porter-1", "porter");
    expect(porter.baseSpeed).toBeCloseTo(0.8, 12);
    expect(porter.speed).toBeCloseTo(0.4, 12);

    const path = pathAt(porter.speed, porter.residentId);
    expect(path.estimatedTravelSeconds).toBeCloseTo(120 / 0.4, 9);
    porter.beginTrip(path, 600, "transporting_goods");
    expect(porter.runtime.estimatedArrivalAt).toBeCloseTo(600 + 300 / 60, 9);
    expect(porter.runtime.estimatedArrivalAt! - 600).toBeCloseTo(5, 9);
  });
});

describe("D 活动参与者：活动不改变步速，天气在规划与行走中只算一次", () => {
  it("去看节庆的居民仍是 0.6 m/s，ETA 与路程吻合", () => {
    const goer = agentFor("festival-goer", "resident");
    const path = pathAt(goer.speed, goer.residentId);
    goer.beginTrip(path, 600, "entertainment");
    expect(goer.speed).toBeCloseTo(0.6, 12);
    expect(goer.runtime.destinationActivity).toBe("entertainment");
    expect(goer.runtime.estimatedArrivalAt).toBeCloseTo(600 + path.estimatedTravelSeconds / 60, 9);
    expect(goer.runtime.estimatedArrivalAt! - 600).toBeCloseTo(120 / 0.6 / 60, 9);
  });

  it("雨天规划速度 = 0.6 × 0.82，行走同样只乘一个 0.82", () => {
    const rain = 0.82;
    const goer = agentFor("rain-goer", "resident");
    const plannedSpeed = effectiveWalkSpeed(goer.baseSpeed, DEFAULT_PEDESTRIAN_MOTION, 1, rain);
    expect(plannedSpeed).toBeCloseTo(0.6 * rain, 12);

    const path = pathAt(plannedSpeed, goer.residentId);
    const minutesToArrive = path.estimatedTravelSeconds / 60;
    const movementSpeed = goer.speed * rain;
    expect(movementSpeed).toBeCloseTo(plannedSpeed, 12);
    expect(movementSpeed * minutesToArrive * 60).toBeCloseTo(120, 9);
  });
});

describe("E 日程出发与 ETA：同一条 120 m 路径，降速后耗时恰好 2 倍", () => {
  it("计划出发提前 1.67 分钟，到达时刻仍钉在 08:00", () => {
    const input = {
      residentId: "scheduled",
      fromLocationId: "home",
      toLocationId: "work",
      fromNodeId: "n0",
      toNodeId: "n1",
      activity: "working" as const,
      targetMinuteOfDay: 8 * 60,
      nowMinuteOfDay: 7 * 60,
      speed: WALK_SPEEDS.resident,
    };
    const base = planTravel(input, fixedQuery());
    const slowed = planTravel({ ...input, speed: effectiveWalkSpeed(WALK_SPEEDS.resident, DEFAULT_PEDESTRIAN_MOTION) }, fixedQuery());
    expect(base.ok).toBe(true);
    expect(slowed.ok).toBe(true);
    if (!base.ok || !slowed.ok) return;

    expect(base.plan.travelSeconds).toBeCloseTo(100, 9);
    expect(slowed.plan.travelSeconds).toBeCloseTo(200, 9);
    expect(slowed.plan.travelSeconds).toBeCloseTo(base.plan.travelSeconds * 2, 9);
    expect(base.plan.departureMinuteOfDay).toBeCloseTo(478 + 1 / 3, 9);
    expect(slowed.plan.departureMinuteOfDay).toBeCloseTo(476 + 2 / 3, 9);
    expect(base.plan.departureMinuteOfDay - slowed.plan.departureMinuteOfDay).toBeCloseTo(100 / 60, 9);

    for (const plan of [base.plan, slowed.plan]) {
      const walker = new PedestrianAgent(plan.residentId, "resident", WALK_SPEEDS.resident, DEFAULT_PEDESTRIAN_MOTION, "home", ORIGIN);
      walker.beginTrip(plan.path, plan.departureMinuteOfDay, plan.activity);
      expect(walker.runtime.estimatedArrivalAt).toBeCloseTo(input.targetMinuteOfDay, 9);
    }
  });
});

describe("F 系统接线：真实城市的步速视图", () => {
  it("motionView 与 navigationView.motion 使用同一组因子，行走者带着 ETA", () => {
    const town = generateTown({ config: cityConfig("stage6") });
    const simulation = initializeTownSimulation(town, { startMinuteOfDay: 6 * 60 });
    const ids = simulation.pedestrians.agentIds();
    expect(ids.length, "有居民").toBeGreaterThan(0);

    for (const residentId of ids.slice(0, 30)) {
      const view = simulation.pedestrians.motionView(residentId);
      expect(view).toBeDefined();
      expect(view!.movementMultiplier).toBe(0.5);
      expect(view!.effectiveSpeed).toBeCloseTo(
        view!.baseSpeed * view!.movementMultiplier * view!.crowdFactor * view!.weatherFactor,
        12,
      );
    }

    for (let minute = 0; minute < 45; minute++) simulation.engine.fastForward(1);
    const moving = ids.find((residentId) => simulation.pedestrians.navigationRuntime(residentId)?.navigationState === "moving");
    expect(moving, "有人在路上").toBeDefined();
    const navigation = simulation.pedestrians.navigationView(moving!);
    expect(navigation, "行走者有导航视图").toBeDefined();
    expect(navigation!.estimatedArrivalMinute, "行走者有 ETA").toBeDefined();
    const motion = navigation!.motion;
    expect(motion, "导航视图带步速明细").toBeDefined();
    expect(motion!.walking).toBe(true);
    expect(motion!.effectiveSpeed).toBeCloseTo(
      motion!.baseSpeed * motion!.movementMultiplier * motion!.crowdFactor * motion!.weatherFactor,
      12,
    );
  });
});
