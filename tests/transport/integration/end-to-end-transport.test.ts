import { describe, expect, it } from "vitest";
import { DEFAULT_TOWN_CONFIG } from "../../../src/world/config";
import { generateTown } from "../../../src/world/generation";
import type { TownWorld } from "../../../src/world/types";
import { initializeTownSimulation, type TownSimulation } from "../../../src/simulation/initialize-town-simulation";
import { TransportRuntime } from "../../../src/simulation/transport-runtime";

const town: TownWorld = generateTown({
  config: {
    ...DEFAULT_TOWN_CONFIG,
    seed: "little-town-001",
    stylePreset: "northern-song-bianjing",
  },
});

const sim: TownSimulation = initializeTownSimulation(town, { startMinuteOfDay: 300 });

describe("end to end transport", () => {
  it("boots a fully wired transport layer", () => {
    expect(sim.transportValidation.valid, JSON.stringify(sim.transportValidation.errors)).toBe(true);
    expect(sim.transport.portValidation.valid).toBe(true);
    const summary = sim.transport.summary();
    // The riverfront row was rebuilt in Stage 6.5 (full-width shopfronts and a
    // three-to-four storey programme), which removed one loading bay and the
    // two edges that fed it. Stage 6.5 also gave the two compounds with a cart
    // space their own stand outside the gate, adding two bays and two edges.
    // Splitting the longitudinal roads at the river gap adds the bank-end nodes
    // and the extra walk edges that used to be one edge jumping the water.
    expect(summary.network.nodes).toBe(207);
    expect(summary.network.edges).toBe(238);
    expect(summary.network.loadingZones).toBe(39);
    expect(summary.network.bridgeEdges).toBe(3);
    expect(summary.network.waterwayNodes).toBe(54);
    expect(summary.network.waterwayEdges).toBe(53);
    expect(summary.network.dockingSlots).toBe(15);
    expect(summary.vehicles.total).toBe(22);
    expect(summary.boats.total).toBe(12);
    expect(summary.bridges.length).toBe(3);
    expect(summary.logistics.cargoTotal).toBe(3);
    expect(sim.engine.clock.minuteOfDay).toBe(300);
    expect(sim.engine.transportSummary()).not.toBeNull();
  });

  it("runs an hour of city life without breaking the transport layer", () => {
    const runtime = new TransportRuntime(town);
    const engine = sim.engine;
    engine.attachTransportSource(runtime);
    for (let step = 0; step < 60; step += 1) {
      expect(engine.fastForward(1)).toBe(1);
    }
    expect(engine.clock.minuteOfDay).toBe(360);
    const summary = engine.transportSummary();
    expect(summary).not.toBeNull();
    expect(summary!.vehicles.total).toBe(22);
    expect(summary!.boats.total).toBe(12);
    expect(summary!.logistics.cargoTotal).toBeGreaterThan(3);
    expect(summary!.logistics.tasksFailed).toBe(0);
    expect(
      summary!.boats.sailing + summary!.boats.waiting + summary!.boats.docked + summary!.boats.unloading + summary!.boats.blocked,
    ).toBe(12);
    const text = JSON.stringify(summary);
    expect(text.includes("NaN")).toBe(false);
    expect(text.includes("Infinity")).toBe(false);
    expect(runtime.portValidation.valid).toBe(true);
  });

  it("replays the same transport history twice", () => {
    const first = new TransportRuntime(town);
    const second = new TransportRuntime(town);
    for (let step = 1; step <= 40; step += 1) {
      first.advance(1, 300 + step);
      second.advance(1, 300 + step);
    }
    expect(JSON.stringify(second.summary())).toBe(JSON.stringify(first.summary()));
  });
});
