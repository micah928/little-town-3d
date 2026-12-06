import { describe, expect, it } from "vitest";
import type { TownWorld } from "../../src/world/types";
import {
  FestivalPresentationController,
  type FestivalPresentationState,
} from "../../src/simulation/events/festival-presentation";
import { planFestivalAtmosphere, pointOnPolyline } from "../../src/render/events/festival-atmosphere-plan";

const world = {
  buildings: [
    { id: "b-1", position: { x: -8, y: 0, z: 0 }, entrance: { x: -8, y: 0, z: 2 } },
    { id: "b-2", position: { x: 8, y: 0, z: 0 }, entrance: { x: 8, y: 0, z: 2 } },
  ],
  greenSpaces: [{ id: "green-1", center: { x: 0, z: 0 } }],
  roads: { nodes: [], edges: [{ id: "road-1", points: [{ x: 0, z: -40 }, { x: 0, z: 40 }] }] },
  river: { centerline: [{ x: -90, z: 0 }, { x: 90, z: 0 }], width: 18 },
  bridges: [{ id: "bridge-1", center: { x: 0, z: 0 }, span: 10 }],
  docks: [{ id: "dock-1", position: { x: 30, z: 0 } }],
} as unknown as TownWorld;

function state(festivalId: string): FestivalPresentationState {
  const profile = new FestivalPresentationController().profileFor(festivalId);
  return {
    festivalId,
    name: profile.name,
    phase: "active",
    windowIndex: 0,
    windowCount: profile.lifecycle.nights,
    night: 1,
    startMinute: 0,
    endMinute: 1440,
    profile,
  };
}

const clear = { type: "clear", windStrength: 1 };

describe("festival atmosphere plan", () => {
  it("puts paired door panels on real entrances around the granted venue", () => {
    const plan = planFestivalAtmosphere({
      states: [state("new-years-eve")],
      events: [{ definitionId: "festival:new-years-eve", venueId: "road-1", status: "active" }],
      world,
      minuteOfDay: 23 * 60 + 45,
      weather: clear,
    });
    expect(plan.active).toEqual(["new-years-eve"]);
    expect(plan.doorPapers).toHaveLength(4);
    expect(plan.doorPapers[0].rotation).toBeCloseTo(0, 5);
    expect(plan.doorPapers[0].x).toBeLessThan(0);
    expect(plan.doorPapers[1].x).toBeGreaterThan(plan.doorPapers[0].x);
  });

  it("fires a separated two-bank volley only inside the new-year window", () => {
    const eve = planFestivalAtmosphere({
      states: [state("new-years-eve")],
      events: [{ definitionId: "festival:new-years-eve", venueId: "road-1", status: "active" }],
      world,
      minuteOfDay: 23 * 60 + 45,
      weather: clear,
    });
    expect(eve.fireworks).toHaveLength(8);
    expect(new Set(eve.fireworks.map((item) => item.delay)).size).toBe(8);
    expect(new Set(eve.fireworks.map((item) => item.shape)).size).toBe(6);
    expect(new Set(eve.fireworks.map((item) => item.band)).size).toBe(3);
    expect(eve.fireworks.every((item) => item.y >= 40)).toBe(true);
    expect(eve.fireworks.every((item) => typeof item.reflectionX === "number" && typeof item.reflectionZ === "number")).toBe(true);
    expect(eve.fireworks.every((item) => Math.abs(item.reflectionZ ?? 99) < 1)).toBe(true);
    expect(eve.firecrackers).toHaveLength(60);
    const noon = planFestivalAtmosphere({
      states: [state("new-years-eve")],
      events: [{ definitionId: "festival:new-years-eve", venueId: "road-1", status: "active" }],
      world,
      minuteOfDay: 12 * 60,
      weather: clear,
    });
    expect(noon.fireworks).toHaveLength(0);
    expect(noon.firecrackers).toHaveLength(0);
  });

  it("seeds river and sky lanterns from the real centreline, skipping bridge and dock water", () => {
    const plan = planFestivalAtmosphere({
      states: [state("lantern-festival")],
      events: [{ definitionId: "festival:lantern-festival", venueId: "green-1", status: "active" }],
      world,
      minuteOfDay: 20 * 60,
      weather: clear,
    });
    expect(plan.riverLanterns.length).toBeGreaterThan(80);
    expect(plan.riverLanterns.length).toBeLessThanOrEqual(120);
    expect(plan.riverLanterns.some((seed) => Math.abs(-90 + 180 * seed.t) < 6.5)).toBe(false);
    expect(plan.skyLanterns.length).toBeGreaterThanOrEqual(20);
    expect(plan.skyLanterns.length).toBeLessThanOrEqual(24);
    expect(plan.fireworks).toHaveLength(8);
    expect(plan.lighting.nightBoost).toBeGreaterThan(1);
  });

  it("keeps mid-autumn flowers and tables while giving the moon priority", () => {
    const plan = planFestivalAtmosphere({
      states: [state("mid-autumn")],
      events: [{ definitionId: "festival:mid-autumn", venueId: "green-1", status: "active" }],
      world,
      minuteOfDay: 20 * 60,
      weather: clear,
    });
    expect(plan.chrysanthemums).toHaveLength(48);
    expect(plan.moonTables).toHaveLength(8);
    expect(plan.lighting.moonPriority).toBe(1);
    expect(plan.fireworks).toHaveLength(8);
    expect(new Set(plan.fireworks.map((item) => item.delay)).size).toBe(8);
  });

  it("puts a willow branch at every door for qingming only", () => {
    const plan = planFestivalAtmosphere({
      states: [state("qingming")],
      events: [{ definitionId: "festival:qingming", venueId: "green-1", status: "active" }],
      world,
      minuteOfDay: 12 * 60,
      weather: clear,
    });
    expect(plan.active).toEqual(["qingming"]);
    expect(plan.willows).toHaveLength(2);
    expect(plan.willows.every((item) => item.z > 2.1)).toBe(true);
    expect(plan.willows.some((item) => item.x < 0)).toBe(true);
    expect(plan.willows.some((item) => item.x > 0)).toBe(true);
    const lantern = planFestivalAtmosphere({
      states: [state("lantern-festival")],
      events: [{ definitionId: "festival:lantern-festival", venueId: "green-1", status: "active" }],
      world,
      minuteOfDay: 12 * 60,
      weather: clear,
    });
    expect(lantern.willows).toHaveLength(0);
  });

  it("withdraws water and fire effects in rain, snow or ice", () => {
    const base = {
      states: [state("lantern-festival")],
      events: [{ definitionId: "festival:lantern-festival", venueId: "green-1", status: "active" }],
      world,
      minuteOfDay: 20 * 60,
    };
    const snow = planFestivalAtmosphere({ ...base, weather: { type: "snow", windStrength: 2 } });
    expect(snow.riverLanterns).toHaveLength(0);
    expect(snow.skyLanterns).toHaveLength(0);
    const icy = planFestivalAtmosphere({ ...base, weather: clear, iceCoverage: 0.8 });
    expect(icy.riverLanterns).toHaveLength(0);
    expect(icy.skyLanterns.length).toBeGreaterThan(0);
  });

  it("returns an empty plan when no observance is active", () => {
    const plan = planFestivalAtmosphere({
      states: [state("lantern-festival")].map((item) => ({ ...item, phase: "preparing" as const })),
      events: [],
      world,
      minuteOfDay: 20 * 60,
      weather: clear,
    });
    expect(plan.active).toHaveLength(0);
    expect(plan.riverLanterns).toHaveLength(0);
    expect(plan.doorPapers).toHaveLength(0);
  });

  it("samples and wraps the centreline by arc length", () => {
    const points = [{ x: -90, z: 0 }, { x: 90, z: 0 }];
    const start = pointOnPolyline(points, 0);
    const middle = pointOnPolyline(points, 0.5);
    const wrapped = pointOnPolyline(points, 1.25);
    expect(start?.x).toBeCloseTo(-90, 5);
    expect(middle?.x).toBeCloseTo(0, 5);
    expect(wrapped?.x).toBeCloseTo(-45, 5);
    expect(start?.heading).toBeCloseTo(Math.PI / 2, 5);
  });
});