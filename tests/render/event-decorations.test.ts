import { describe, expect, it } from "vitest";
import {
  LANTERN_LIMIT,
  planEventDecorations,
  type DecorationEventInput,
  type DecorationStallInput,
} from "../../src/render/events/event-decorations";

const lantern: DecorationEventInput = {
  id: "ev-1",
  definitionId: "festival:lantern-festival",
  category: "festival",
  status: "active",
  venueId: "edge-003",
  tags: ["lantern", "night"],
};

function stall(index: number, eventId = "ev-1"): DecorationStallInput {
  return { id: `stall-${String(index).padStart(3, "0")}`, eventId, x: index * 3.6, z: -100, rotation: 0, isOpen: true };
}

describe("festival decorations", () => {
  it("hangs a lantern over every stall and posts at both ends", () => {
    const plan = planEventDecorations({ events: [lantern], stalls: [stall(0), stall(1), stall(2)] });
    expect(plan.lanterns).toHaveLength(3);
    expect(plan.posts).toHaveLength(2);
    expect(plan.posts[0].x).toBe(0);
    expect(plan.posts[1].x).toBeCloseTo(7.2);
    expect(plan.banners).toHaveLength(1);
    // The banner stands beside the row, not on it.
    expect(plan.banners[0].z).toBeLessThan(-100);
    // One rope from pole to pole, spanning the whole row.
    expect(plan.strings).toHaveLength(1);
    expect(plan.strings[0]).toMatchObject({ x1: 0, z1: -100, x2: 7.2, z2: -100 });
  });

  it("hangs no rope when a lone stall cannot carry one", () => {
    const plan = planEventDecorations({ events: [lantern], stalls: [stall(0)] });
    expect(plan.posts).toHaveLength(1);
    expect(plan.strings).toHaveLength(0);
  });

  it("leaves a finished or unlit street bare", () => {
    expect(planEventDecorations({ events: [{ ...lantern, status: "completed" }], stalls: [stall(0)] })).toEqual({
      lanterns: [], posts: [], banners: [], stages: [], strings: [], windowLights: [],
    });
    const plain: DecorationEventInput = { ...lantern, tags: [], category: "public" };
    expect(planEventDecorations({ events: [plain], stalls: [stall(0)] }).lanterns).toHaveLength(0);
  });

  it("lights the window of each shop that fronts the dressed street", () => {
    const plan = planEventDecorations({
      events: [lantern],
      stalls: [stall(0), stall(1), stall(2)],
      buildings: [
        { x: 0, z: -96, rotation: 0, width: 8, depth: 6 },
        { x: 300, z: -96, rotation: 0, width: 8, depth: 6 },
      ],
    });
    expect(plan.windowLights).toHaveLength(1);
    // The pane sits just off the wall that faces the stalls, looking south.
    expect(plan.windowLights[0].x).toBeCloseTo(0);
    expect(plan.windowLights[0].z).toBeCloseTo(-99.06);
    // Facing south: -PI and +PI are the same plane.
    expect(Math.abs(plan.windowLights[0].rotation)).toBeCloseTo(Math.PI);
  });

  it("raises a stage on the ground of a performance", () => {
    const performance: DecorationEventInput = {
      id: "ev-2",
      definitionId: "street-performance",
      category: "public",
      status: "peak",
      venueId: "green-01",
    };
    const plan = planEventDecorations({
      events: [performance],
      stalls: [],
      venueCentre: () => ({ x: 40, z: -12 }),
    });
    expect(plan.stages).toHaveLength(1);
    expect(plan.stages[0]).toMatchObject({ x: 40, z: -12, width: 6, depth: 3.6 });
    expect(plan.banners).toHaveLength(1);
  });

  it("caps the lanterns and stays deterministic under shuffled input", () => {
    const stalls = Array.from({ length: 140 }, (_, index) => stall(index));
    const plan = planEventDecorations({ events: [lantern], stalls });
    expect(plan.lanterns).toHaveLength(LANTERN_LIMIT);
    const shuffled = [...stalls].reverse();
    expect(planEventDecorations({ events: [lantern], stalls: shuffled })).toEqual(plan);
  });
});
