import { describe, expect, it } from "vitest";
import {
  buildCrowdStats,
  countMovement,
} from "../../../src/simulation/pedestrians/crowd-stats";
import type { PedestrianTransform } from "../../../src/simulation/pedestrians/pedestrian-types";
import { initializeTownSimulation } from "../../../src/simulation/initialize-town-simulation";
import { cityConfig } from "../../../src/world/city-scale";
import { generateTown } from "../../../src/world/generation";

function walker(id: string, state: PedestrianTransform["movementState"], x = 0, z = 0): PedestrianTransform {
  return {
    residentId: id,
    position: { x, y: 0, z },
    rotation: 0,
    velocity: 0,
    walking: state === "walking",
    animationPhase: 0,
    movementState: state,
    characterPreset: "resident",
  };
}

const town = generateTown({ config: cityConfig("stage7") });
const simulation = initializeTownSimulation(town, { startMinuteOfDay: 6 * 60 });

describe("人群统计", () => {
  it("把行者分成走、站、等三类，合计等于人数", () => {
    const tally = countMovement([
      walker("res-0001", "walking"),
      walker("res-0002", "walking"),
      walker("res-0003", "standing"),
      walker("res-0004", "waiting"),
    ]);
    expect(tally).toEqual({ walking: 2, standing: 1, waiting: 1 });
  });

  it("汇总两个来源时字段一一对应，不推断任何数", () => {
    const stats = buildCrowdStats(
      {
        total: 10,
        atHome: 4,
        atWork: 3,
        visiting: 1,
        travelling: 1,
        waiting: 1,
        byActivity: { working: 3, shopping: 2 },
        venueSeats: 40,
        venueSeated: 7,
      },
      { walking: 2, standing: 6, waiting: 2 },
      {
        active: 3,
        participants: 6,
        started: 5,
        finished: 2,
        longestMinutes: 12,
        byKind: { family: 1, neighbour: 1, coworker: 1, service: 0, gathering: 0 },
        totalByKind: { family: 2, neighbour: 2, coworker: 1, service: 0, gathering: 0 },
        recent: 3,
      },
    );
    expect(stats.total).toBe(10);
    expect(stats.moving).toBe(2);
    expect(stats.standing).toBe(6);
    expect(stats.waitingWalkers).toBe(2);
    expect(stats.waiting).toBe(1);
    expect(stats.atHome + stats.atWork + stats.visiting + stats.travelling + stats.waiting).toBe(10);
    expect(stats.byActivity.shopping).toBe(2);
    expect(stats.conversations).toBe(3);
    expect(stats.conversationParticipants).toBe(6);
  });

  it("真实城市里五个相位相加等于居民总数，座位不超卖", () => {
    for (let minute = 0; minute < 60; minute++) {
      simulation.engine.fastForward(1);
      if (minute % 10 !== 9) continue;
      const minuteOfDay = (6 * 60 + minute + 1) % 1440;
      const stats = simulation.pedestrians.crowdStats(minuteOfDay, simulation.engine.clock.totalMinutes);
      expect(stats.total).toBe(simulation.world.residents.length);
      expect(stats.moving + stats.standing + stats.waitingWalkers).toBe(stats.total);
      expect(stats.atHome + stats.atWork + stats.visiting + stats.travelling + stats.waiting).toBe(stats.total);
      expect(stats.venueSeated).toBeLessThanOrEqual(stats.venueSeats);
      const snapshot = simulation.engine.snapshot();
      expect(snapshot.crowd?.total).toBe(stats.total);
      expect(snapshot.crowd?.moving).toBe(stats.moving);
      expect((snapshot.gatherings ?? []).length).toBeLessThanOrEqual(8);
      for (const spot of snapshot.gatherings ?? []) {
        expect(spot.count).toBeGreaterThan(0);
        expect(spot.label.length).toBeGreaterThan(0);
      }
    }
  });

  it("聚集点按人数降序且都有真实地点 id", () => {
    const spots = simulation.pedestrians.gatherings(6);
    expect(spots.length).toBeGreaterThan(0);
    for (let i = 1; i < spots.length; i++) expect(spots[i - 1].count).toBeGreaterThanOrEqual(spots[i].count);
    for (const spot of spots) expect(spot.locationId.length).toBeGreaterThan(0);
  });
});
