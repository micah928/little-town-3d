import { describe, expect, it } from "vitest";
import { initializeTownSimulation } from "../../../src/simulation/initialize-town-simulation";
import { cityConfig } from "../../../src/world/city-scale";
import { generateTown } from "../../../src/world/generation";

const town = generateTown({ config: cityConfig("stage6") });

describe("没有步行节点的节庆场地", () => {
  it("清明在绿地上也有人赴会，邀请不会被空 spot 拒光", () => {
    const simulation = initializeTownSimulation(town, { startMinuteOfDay: 6 * 60, targetResidents: 120 });
    const start = simulation.engine.clock.totalMinutes + 60;
    const booked = simulation.events.schedule("festival:qingming", start);
    if (!("event" in booked)) throw new Error(`expected a booking, got ${booked.rejected}`);
    simulation.engine.fastForward(120);
    expect(simulation.events.get(booked.event.id)?.status).toBe("active");
    expect(simulation.eventCrowd.stats().byActivity["spring-outing"]).toBeGreaterThan(0);
  }, 60_000);
});
