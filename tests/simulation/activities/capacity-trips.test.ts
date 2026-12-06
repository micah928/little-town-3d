import { describe, expect, it } from "vitest";
import { initializeTownSimulation } from "../../../src/simulation/initialize-town-simulation";
import { cityConfig } from "../../../src/world/city-scale";
import { generateTown } from "../../../src/world/generation";

const town = generateTown({ config: cityConfig("stage7") });
const simulation = initializeTownSimulation(town, { startMinuteOfDay: 5 * 60 });

describe("活动调度接进步行系统", () => {
  it("按容量选址后，居民照常出门、有座位上限、目的地都可达", () => {
    let peakSeated = 0;
    let seats = 0;
    for (let minute = 0; minute < 90; minute++) {
      simulation.engine.fastForward(1);
      if (minute % 15 !== 14) continue;
      const summary = simulation.pedestrians.activitySummary((5 * 60 + minute + 1) % 1440);
      expect(summary.total).toBe(simulation.world.residents.length);
      expect(summary.venueSeated).toBeLessThanOrEqual(summary.venueSeats);
      seats = Math.max(seats, summary.venueSeats);
      peakSeated = Math.max(peakSeated, summary.venueSeated);
      const counted =
        summary.atHome + summary.atWork + summary.visiting + summary.travelling + summary.waiting;
      expect(counted).toBe(summary.total);
    }
    const metrics = simulation.pedestrians.planMetrics();
    expect(metrics.departed).toBeGreaterThan(100);
    expect(metrics.planned).toBeGreaterThan(50);
    expect(peakSeated).toBeGreaterThan(0);
    expect(peakSeated).toBeLessThan(seats);

    const destinations = new Set(simulation.pedestrians.dispatchHistory().map((entry) => entry.to));
    expect(destinations.size).toBeGreaterThan(2);
    expect(simulation.pedestrians.summary().moving).toBeGreaterThan(0);
  });

  it("夜里回家后把茶坊座位还回来", () => {
    // A smaller town keeps this end-to-end check cheap; the seat ledger is the
    // same code path. One full day later every block is sleep-at-home again, so
    // a leaked seat would still be held at 05:00.
    const day = initializeTownSimulation(town, { startMinuteOfDay: 5 * 60, targetResidents: 300 });
    let seatedAtNoon = 0;
    let seatedAtDawn = 0;
    for (let minute = 0; minute < 1440; minute++) {
      day.engine.fastForward(1);
      const summary = day.pedestrians.activitySummary((5 * 60 + minute + 1) % 1440);
      if (minute === 420) seatedAtNoon = summary.venueSeated;
      seatedAtDawn = summary.venueSeated;
    }
    expect(seatedAtNoon).toBeGreaterThan(0);
    expect(seatedAtDawn).toBe(0);
  });
});
