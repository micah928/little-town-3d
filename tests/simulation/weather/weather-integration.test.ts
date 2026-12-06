import { describe, expect, it } from "vitest";
import { initializeTownSimulation } from "../../../src/simulation/initialize-town-simulation";
import { cityConfig } from "../../../src/world/city-scale";
import { generateTown } from "../../../src/world/generation";

const town = generateTown({ config: cityConfig("stage6") });

function run(forcedWeather: "clear" | "heavy-rain") {
  const simulation = initializeTownSimulation(town, {
    startMinuteOfDay: 5 * 60,
    targetResidents: 300,
    forcedWeather,
  });
  for (let minute = 0; minute < 720; minute++) simulation.engine.fastForward(1);
  return { simulation, metrics: simulation.pedestrians.planMetrics() };
}

describe("天气接进步行与经济", () => {
  it("雨天把露天闲暇推迟，晴天一次都不推迟", () => {
    const rain = run("heavy-rain");
    const clear = run("clear");

    expect(rain.simulation.engine.snapshot().weather?.type).toBe("heavy-rain");
    expect(rain.simulation.engine.snapshot().weather?.label).toBe("大雨");
    expect(rain.metrics.weatherSkipped).toBeGreaterThan(0);
    expect(clear.metrics.weatherSkipped).toBe(0);

    // The rest of the schedule still runs: residents leave home and arrive.
    expect(rain.metrics.departed).toBeGreaterThan(0);
    const walkers = rain.simulation.pedestrians.summary();
    const residents = rain.simulation.world.residents.length;
    expect(residents).toBeGreaterThan(100);
    expect(walkers.total).toBe(residents);
    expect(walkers.moving + walkers.waiting + walkers.standing + walkers.blocked + walkers.arrived)
      .toBe(residents);
  }, 60_000);
});
