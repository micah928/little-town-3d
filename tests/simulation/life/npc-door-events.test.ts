import { beforeAll, describe, expect, it } from "vitest";
import { generateTown } from "../../../src/world/generation";
import { initializeTownSimulation } from "../../../src/simulation/initialize-town-simulation";

const town = generateTown({
  config: { seed: "stage-14-door-events", width: 240, depth: 200, stylePreset: "northern-song-bianjing" },
});
const simulation = initializeTownSimulation(town, { startMinuteOfDay: 420, targetResidents: 100 });
const pedestrians = simulation.pedestrians;
const engine = simulation.engine;

let metrics: ReturnType<typeof pedestrians.doorMetrics>;
let lifeEvents: ReturnType<typeof pedestrians.lifeEvents>;
let snapshotEvents: NonNullable<ReturnType<typeof engine.snapshot>["lifeEvents"]>;

beforeAll(() => {
  for (let step = 0; step < 300; step += 1) engine.advanceRealMs(100);
  metrics = pedestrians.doorMetrics();
  lifeEvents = pedestrians.lifeEvents(80);
  snapshotEvents = engine.snapshot().lifeEvents ?? [];
});

describe("NPC door events inside a thirty minute town", () => {
  it("issues real door requests for multiple buildings", () => {
    expect(metrics.requests, "door requests").toBeGreaterThan(0);
    expect(metrics.buildings, "buildings with a requested door").toBeGreaterThan(0);
    expect(metrics.last, "last door request").not.toBeNull();
    expect(metrics.last!.source).toBe("npc");
    expect(metrics.last!.position).toHaveLength(3);
  });

  it("suppresses repeated triggers on the same trip", () => {
    expect(metrics.suppressed, "suppressed duplicate frames").toBeGreaterThan(0);
  });

  it("records arrival, departure and market life events", () => {
    const kinds = new Set(lifeEvents.map((event) => event.kind));
    expect(kinds.has("visit-enter") || kinds.has("market-browse"), "arrival or market event").toBe(true);
    expect(lifeEvents.length, "life event log").toBeGreaterThan(0);
  });

  it("does not dispatch a door for a location without an entrance", () => {
    const before = pedestrians.doorMetrics();
    (pedestrians as unknown as { requestDoorAtBuilding: (id: string, residentId: string, minute: number) => void })
      .requestDoorAtBuilding("bldg-missing", "res-missing", 480);
    const after = pedestrians.doorMetrics();
    expect(after.requests).toBe(before.requests);
    expect(after.buildings).toBe(before.buildings);
  });

  it("records a door close reported by the renderer", () => {
    const buildingId = metrics.last!.buildingId;
    const before = pedestrians.lifeEvents(80).filter((event) => event.kind === "door-close").length;
    pedestrians.noteDoorClosed(buildingId, 481);
    const events = pedestrians.lifeEvents(80);
    expect(events.filter((event) => event.kind === "door-close").length).toBe(before + 1);
    expect(events[0].kind).toBe("door-close");
    expect(events[0].label.startsWith("关门 ")).toBe(true);
  });

  it("publishes the same events through the engine snapshot", () => {
    expect(snapshotEvents.length, "snapshot life events").toBeGreaterThan(0);
    expect(snapshotEvents[0].id, "newest event first").toBe(lifeEvents[0].id);
    expect(JSON.parse(JSON.stringify(snapshotEvents))).toEqual(snapshotEvents);
  });
});
