import { describe, expect, it } from "vitest";
import { initializeTownSimulation } from "../../../src/simulation/initialize-town-simulation";
import { cityConfig } from "../../../src/world/city-scale";
import { generateTown } from "../../../src/world/generation";
import type { WorldPoint3 } from "../../../src/world/coordinates";

const town = generateTown({ config: cityConfig("stage7") });
const simulation = initializeTownSimulation(town, { startMinuteOfDay: 6 * 60 });

/** Perpendicular XZ distance from a walker to its own route. */
function distanceToRoute(position: WorldPoint3, points: WorldPoint3[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lengthSquared = dx * dx + dz * dz;
    const t = lengthSquared < 1e-9 ? 0 : Math.max(0, Math.min(1, ((position.x - a.x) * dx + (position.z - a.z) * dz) / lengthSquared));
    const x = a.x + dx * t;
    const z = a.z + dz * t;
    best = Math.min(best, Math.hypot(position.x - x, position.z - z));
  }
  return best;
}

describe("大规模移动：分带刷新与路线约束", () => {
  it("每个带都有人，行进中的行人都落在自己的路线上", () => {
    simulation.pedestrians.setViewFocus({ x: -30, z: 40 });
    let peakMoving = 0;
    let sampledWalkers = 0;
    for (let minute = 0; minute < 45; minute++) {
      simulation.engine.fastForward(1);
      if (minute % 15 !== 14) continue;
      peakMoving = Math.max(peakMoving, simulation.pedestrians.summary().moving);
      for (const residentId of simulation.pedestrians.agentIds()) {
        const transform = simulation.pedestrians.transform(residentId);
        const runtime = simulation.pedestrians.navigationRuntime(residentId);
        const path = simulation.pedestrians.pathFor(residentId);
        if (!transform || !runtime || !path || runtime.navigationState !== "moving") continue;
        sampledWalkers += 1;
        const offRoute = distanceToRoute(transform.position, path.points);
        expect(offRoute, residentId + " stays on its route").toBeLessThan(0.45);
        expect(Number.isFinite(transform.position.x + transform.position.z), residentId + " finite").toBe(true);
        expect(transform.walking, residentId + " is walking").toBe(true);
      }
    }

    expect(peakMoving, "walkers on the street").toBeGreaterThan(20);
    expect(sampledWalkers, "walkers sampled while moving").toBeGreaterThan(30);

    const bands = simulation.pedestrians.bandMetrics();
    expect(bands.detailedSteps).toBeGreaterThan(0);
    expect(bands.near, "near band resolved").toBeGreaterThan(0);
    expect(bands.mid, "mid band resolved").toBeGreaterThan(0);
    expect(bands.far, "far band resolved").toBeGreaterThan(0);

    const metrics = simulation.pedestrians.planMetrics();
    expect(metrics.departed, "trips dispatched").toBeGreaterThan(50);
    expect(metrics.pathFailed, "no route failures").toBe(0);
  });

  it("keeps far walkers moving between their rare updates", () => {
    // A focus far outside the city puts every walker in the far band at once.
    const focus = { x: 0, z: 500 };
    simulation.pedestrians.setViewFocus(focus);
    for (let minute = 0; minute < 20; minute++) simulation.engine.fastForward(1);

    const farTravelled = new Map<string, number>();
    for (const residentId of simulation.pedestrians.agentIds()) {
      const transform = simulation.pedestrians.transform(residentId);
      const runtime = simulation.pedestrians.navigationRuntime(residentId);
      if (!transform || !runtime || runtime.navigationState !== "moving") continue;
      farTravelled.set(residentId, runtime.travelledDistance);
    }
    expect(farTravelled.size, "walkers out in the far band").toBeGreaterThan(0);

    for (let minute = 0; minute < 3; minute++) simulation.engine.fastForward(1);
    let progressed = 0;
    let rerouted = 0;
    let frozen = 0;
    for (const [residentId, before] of farTravelled) {
      const runtime = simulation.pedestrians.navigationRuntime(residentId);
      if (!runtime || runtime.navigationState !== "moving") {
        progressed += 1;
        continue;
      }
      // An invitation to a festival can restart a trip from the doorstep, which
      // resets the distance counter. That is a new route, not a frozen walker.
      if (runtime.travelledDistance > before + 0.3) progressed += 1;
      else if (runtime.travelledDistance < before - 0.01) rerouted += 1;
      else frozen += 1;
    }
    expect(frozen, "far walkers were never frozen").toBe(0);
    expect(progressed + rerouted).toBe(farTravelled.size);
  });
});
