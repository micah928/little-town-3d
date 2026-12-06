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
const STEP_SECONDS = STEP_MINUTES * 60;
const MAX_WALK_SPEED = 1.35;
const TOTAL_STEPS = 200;

interface Point3 {
  x: number;
  y: number;
  z: number;
}

interface ArrivalRecord {
  residentId: string;
  state: string;
  position: Point3;
  lastPoint: Point3 | null;
  travelledDistance: number;
  totalDistance: number;
}

interface Evidence {
  allowedStep: number;
  maxMoved: number;
  stepViolations: string[];
  travelledViolations: string[];
  everMoved: string[];
  arrivals: ArrivalRecord[];
  blocked: number;
  samples: number;
  finalMinute: number;
}

function runScenario(): Evidence {
  const allowedStep = MAX_WALK_SPEED * STEP_SECONDS + 0.5;
  const evidence: Evidence = {
    allowedStep,
    maxMoved: 0,
    stepViolations: [],
    travelledViolations: [],
    everMoved: [],
    arrivals: [],
    blocked: 0,
    samples: 0,
    finalMinute: 0,
  };
  const previous = new Map<string, { x: number; z: number; travelled: number }>();
  const moved = new Set<string>();
  const arrived = new Set<string>();
  for (let step = 0; step < TOTAL_STEPS; step += 1) {
    engine.advanceRealMs(STEP_MS);
    for (const residentId of pedestrians.agentIds()) {
      const runtime = pedestrians.navigationRuntime(residentId);
      const transform = pedestrians.transform(residentId);
      if (!runtime || !transform) continue;
      evidence.samples += 1;
      if (runtime.navigationState === "arrived" && !arrived.has(residentId)) {
        arrived.add(residentId);
        const path = pedestrians.pathFor(residentId);
        const points = path ? path.points : [];
        evidence.arrivals.push({
          residentId,
          state: runtime.navigationState,
          position: { x: transform.position.x, y: transform.position.y, z: transform.position.z },
          lastPoint: points.length > 0 ? { ...points[points.length - 1] } : null,
          travelledDistance: runtime.travelledDistance,
          totalDistance: runtime.totalDistance,
        });
      }
      if (runtime.navigationState !== "moving") {
        previous.delete(residentId);
        continue;
      }
      moved.add(residentId);
      const last = previous.get(residentId);
      if (last) {
        const movedMetres = Math.hypot(transform.position.x - last.x, transform.position.z - last.z);
        if (movedMetres > evidence.maxMoved) evidence.maxMoved = movedMetres;
        if (movedMetres > allowedStep + 1e-9) {
          evidence.stepViolations.push(
            residentId + " moved " + movedMetres + " m in one " + STEP_MINUTES + " min step (step " + step + ")",
          );
        }
        if (runtime.travelledDistance < last.travelled - 1e-9) {
          evidence.travelledViolations.push(
            residentId + " travelled " + last.travelled + " -> " + runtime.travelledDistance + " (step " + step + ")",
          );
        }
      }
      previous.set(residentId, {
        x: transform.position.x,
        z: transform.position.z,
        travelled: runtime.travelledDistance,
      });
    }
  }
  evidence.everMoved = Array.from(moved);
  evidence.blocked = pedestrians.summary().blocked;
  evidence.finalMinute = engine.clock.totalMinutes;
  return evidence;
}

let evidence: Evidence;

beforeAll(() => {
  evidence = runScenario();
});

describe("pedestrian arrival inside a twenty minute town", () => {
  it("never teleports between samples", () => {
    expect(evidence.stepViolations, "step violations").toEqual([]);
    expect(evidence.maxMoved, "max movement per step").toBeGreaterThan(0);
    expect(evidence.maxMoved, "max movement per step").toBeLessThanOrEqual(evidence.allowedStep);
    expect(evidence.samples, "sampled agent steps").toBeGreaterThan(0);
  });

  it("never rewinds the travelled distance", () => {
    expect(evidence.travelledViolations, "travelled regressions").toEqual([]);
    expect(evidence.everMoved.length, "residents that walked").toBeGreaterThanOrEqual(1);
  });

  it("arrives exactly on the last path point", () => {
    expect(evidence.arrivals.length, "arrivals within twenty minutes").toBeGreaterThanOrEqual(1);
    for (const arrival of evidence.arrivals) {
      expect(arrival.state, "state for " + arrival.residentId).toBe("arrived");
      expect(arrival.lastPoint, "path last point for " + arrival.residentId).not.toBeNull();
      if (!arrival.lastPoint) continue;
      const gap = Math.hypot(
        arrival.position.x - arrival.lastPoint.x,
        arrival.position.y - arrival.lastPoint.y,
        arrival.position.z - arrival.lastPoint.z,
      );
      expect(gap, "arrival gap for " + arrival.residentId).toBeLessThan(0.5);
      expect(arrival.travelledDistance, "travelled for " + arrival.residentId).toBeCloseTo(
        arrival.totalDistance,
        6,
      );
    }
  });

  it("blocks nobody in the short scenario", () => {
    expect(evidence.blocked, "blocked residents").toBe(0);
  });

  it("advances the clock by the simulated window", () => {
    expect(evidence.finalMinute, "final minute").toBeCloseTo(420 + TOTAL_STEPS * STEP_MINUTES, 6);
  });
});
