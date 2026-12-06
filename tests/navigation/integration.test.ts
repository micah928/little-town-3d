import { beforeAll, describe, expect, it } from "vitest";
import { generateTown } from "../../src/world/generation";
import { initializeTownSimulation } from "../../src/simulation/initialize-town-simulation";

const town = generateTown({
  config: { seed: "little-town-001", width: 240, depth: 200, stylePreset: "northern-song-bianjing" },
});
const simulation = initializeTownSimulation(town, { startMinuteOfDay: 420, targetResidents: 100 });
const pedestrians = simulation.pedestrians;
const engine = simulation.engine;

const STEP_MS = 100;
const STEP_MINUTES = 0.1;
const TOTAL_STEPS = 600;

interface IntegrationEvidence {
  departed: string[];
  bridgeEdgeIdsWalked: string[];
  bridgeWalkers: string[];
  summary: ReturnType<typeof pedestrians.summary>;
  planMetrics: Record<string, number>;
  pathStats: ReturnType<typeof engine.pathfindingStats>;
  validation: { valid: boolean; errors: string[]; warnings: string[] };
  finalMinute: number;
  distinctPaths: number;
  missingPaths: number;
}

function runScenario(): IntegrationEvidence {
  const bridgeEdgeIds = new Set(
    simulation.navigation.network.edges.filter((edge) => edge.kind === "bridge").map((edge) => edge.id),
  );
  const departed = new Set<string>();
  const bridgeWalkers = new Set<string>();
  const bridgeEdgesWalked = new Set<string>();
  const seenPaths = new Set<string>();
  let missingPaths = 0;
  for (let step = 0; step < TOTAL_STEPS; step += 1) {
    engine.advanceRealMs(STEP_MS);
    for (const residentId of pedestrians.agentIds()) {
      const runtime = pedestrians.navigationRuntime(residentId);
      if (!runtime) continue;
      if (runtime.navigationState === "moving" || runtime.navigationState === "arrived") {
        departed.add(residentId);
      }
      if (!runtime.pathId || seenPaths.has(runtime.pathId)) continue;
      seenPaths.add(runtime.pathId);
      const path = pedestrians.pathFor(residentId);
      if (!path) {
        missingPaths += 1;
        continue;
      }
      for (const edgeId of path.edgeIds) {
        if (!bridgeEdgeIds.has(edgeId)) continue;
        bridgeEdgesWalked.add(edgeId);
        bridgeWalkers.add(residentId);
      }
    }
  }
  return {
    departed: Array.from(departed).sort(),
    bridgeEdgeIdsWalked: Array.from(bridgeEdgesWalked).sort(),
    bridgeWalkers: Array.from(bridgeWalkers).sort(),
    summary: pedestrians.summary(),
    planMetrics: pedestrians.planMetrics(),
    pathStats: engine.pathfindingStats(),
    validation: simulation.navigationValidation,
    finalMinute: engine.clock.totalMinutes,
    distinctPaths: seenPaths.size,
    missingPaths,
  };
}

let evidence: IntegrationEvidence;

beforeAll(() => {
  evidence = runScenario();
});

describe("bianjing pedestrian integration over one hour", () => {
  it("keeps the walk network valid", () => {
    expect(evidence.validation.errors, "validation errors").toEqual([]);
    expect(evidence.validation.valid, "network valid").toBe(true);
  });

  it("never blocks a resident", () => {
    expect(evidence.summary.blocked, "blocked residents").toBe(0);
    expect(evidence.planMetrics.pathFailed, "failed plans").toBe(0);
  });

  it("sends at least five residents on their way", () => {
    expect(evidence.departed.length, "departed residents").toBeGreaterThanOrEqual(5);
    expect(evidence.missingPaths, "residents without a stored path").toBe(0);
    expect(evidence.distinctPaths, "distinct paths").toBeGreaterThanOrEqual(5);
  });

  it("walks real people across a bridge", () => {
    expect(evidence.bridgeEdgeIdsWalked.length, "bridge edges walked").toBeGreaterThanOrEqual(1);
    expect(evidence.bridgeWalkers.length, "residents crossing a bridge").toBeGreaterThanOrEqual(1);
  });

  it("finds paths through a warm cache", () => {
    expect(evidence.pathStats.requests, "path requests").toBeGreaterThan(0);
    expect(evidence.pathStats.hits, "cache hits").toBeGreaterThan(0);
    expect(evidence.pathStats.hits / evidence.pathStats.requests, "hit rate").toBeGreaterThan(0);
    expect(evidence.pathStats.averageComputeMs, "average compute ms").toBeLessThan(5);
  });

  it("advances a full simulated hour", () => {
    expect(evidence.finalMinute, "final minute").toBeCloseTo(420 + TOTAL_STEPS * STEP_MINUTES, 6);
    expect(evidence.summary.total, "residents").toBeGreaterThan(0);
    expect(evidence.summary.arrived, "arrivals").toBeGreaterThanOrEqual(1);
  });
});
