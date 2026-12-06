import { describe, expect, it } from "vitest";
import {
  FestivalPresentationController,
  type FestivalPresentationState,
} from "../../../src/simulation/events/festival-presentation";
import {
  RIVER_ICE_CLOSED_COVERAGE,
  RIVER_NIGHT_SERVICE_FACTOR,
  riverOperationsPolicy,
} from "../../../src/simulation/events/river-operations";

function state(festivalId: string, phase: FestivalPresentationState["phase"] = "active"): FestivalPresentationState {
  const profile = new FestivalPresentationController().profileFor(festivalId);
  return {
    festivalId,
    name: profile.name,
    phase,
    windowIndex: 0,
    windowCount: profile.lifecycle.nights,
    night: 1,
    startMinute: 0,
    endMinute: 1440,
    profile,
  };
}

describe("river operations policy", () => {
  it("keeps ordinary daytime service when nothing is happening", () => {
    const policy = riverOperationsPolicy([], 0, 12 * 60);
    expect(policy.level).toBe("normal");
    expect(policy.serviceFactor).toBe(1);
    expect(policy.closed).toBe(false);
  });

  it("closes the water for ice before any festival can claim it", () => {
    const policy = riverOperationsPolicy([state("dragon-boat")], RIVER_ICE_CLOSED_COVERAGE + 0.01, 10 * 60);
    expect(policy.level).toBe("ice");
    expect(policy.closed).toBe(true);
    expect(policy.serviceFactor).toBe(0);
  });

  it("lets a race course close ordinary traffic but keep its declared factor", () => {
    const policy = riverOperationsPolicy([state("dragon-boat")], 0, 10 * 60);
    expect(policy.level).toBe("race-course");
    expect(policy.closed).toBe(true);
    expect(policy.serviceFactor).toBeCloseTo(0.4, 5);
    expect(policy.festivalId).toBe("dragon-boat");
  });

  it("reduces service for the lantern-zone before generic night reduction", () => {
    const policy = riverOperationsPolicy([state("lantern-festival")], 0, 23 * 60);
    expect(policy.level).toBe("lantern-zone");
    expect(policy.closed).toBe(false);
    expect(policy.serviceFactor).toBeCloseTo(0.25, 5);
  });

  it("uses the lowest declared factor when several reduced observances overlap", () => {
    const policy = riverOperationsPolicy([state("new-year"), state("new-years-eve")], 0, 20 * 60);
    expect(policy.level).toBe("reduced");
    expect(policy.festivalId).toBe("new-years-eve");
    expect(policy.serviceFactor).toBeCloseTo(0.35, 5);
  });

  it("reduces ordinary night traffic even without a festival", () => {
    const policy = riverOperationsPolicy([], 0, 23 * 60);
    expect(policy.level).toBe("reduced");
    expect(policy.serviceFactor).toBe(RIVER_NIGHT_SERVICE_FACTOR);
    expect(policy.closed).toBe(false);
  });

  it("ignores preparing observances until they are active", () => {
    const policy = riverOperationsPolicy([state("dragon-boat", "preparing")], 0, 10 * 60);
    expect(policy.level).toBe("normal");
  });

  it("switches to night service exactly at 22:00 and back at 05:00", () => {
    expect(riverOperationsPolicy([], 0, 22 * 60 - 1).level).toBe("normal");
    expect(riverOperationsPolicy([], 0, 22 * 60).level).toBe("reduced");
    expect(riverOperationsPolicy([], 0, 5 * 60 - 1).level).toBe("reduced");
    expect(riverOperationsPolicy([], 0, 5 * 60).level).toBe("normal");
  });

  it("closes only once ice is above the dispatcher limit", () => {
    expect(riverOperationsPolicy([], RIVER_ICE_CLOSED_COVERAGE, 12 * 60).level).toBe("normal");
    expect(riverOperationsPolicy([], RIVER_ICE_CLOSED_COVERAGE + 0.001, 12 * 60).level).toBe("ice");
  });
});
