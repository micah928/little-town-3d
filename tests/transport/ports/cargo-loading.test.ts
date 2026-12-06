import { describe, expect, it } from "vitest";
import type { FreightCargo } from "../../../src/simulation/logistics/logistics-types";
import {
  advanceLoading,
  loadingMinutes,
  loadingProgress,
  startLoading,
} from "../../../src/simulation/ports/loading-system";

function cargo(id: string, quantity: number): FreightCargo {
  return {
    id,
    type: "grain",
    quantity,
    weight: quantity * 1.2,
    sourceLocationId: "port-dock-000",
    destinationLocationId: "port-bldg-0017",
    status: "stored",
    lastLocationId: "port-dock-000",
  };
}

describe("loading time", () => {
  it("works bulk cargo faster than crates", () => {
    expect(loadingMinutes(10, 1, "bulk")).toBe(3.5);
    expect(loadingMinutes(10, 1, "crate")).toBe(6);
    expect(loadingMinutes(10, 2, "bulk")).toBe(1.8);
    expect(loadingMinutes(10, 2, "crate")).toBe(3);
    expect(loadingMinutes(10, 1, "bulk")).toBeLessThan(loadingMinutes(10, 1, "crate"));
  });

  it("floors the crew at one hand", () => {
    expect(loadingMinutes(10, 0, "bulk")).toBe(3.5);
    expect(loadingMinutes(10, -3, "bulk")).toBe(3.5);
    expect(loadingMinutes(10, 1, "bulk")).toBe(loadingMinutes(10, 0, "bulk"));
  });

  it("never returns less than half a minute", () => {
    expect(loadingMinutes(0, 4, "crate")).toBe(0.5);
    expect(loadingMinutes(1, 6, "bulk")).toBe(0.5);
    expect(loadingMinutes(0.01, 1, "bulk")).toBe(0.5);
  });

  it("scales with quantity and rounds to a tenth", () => {
    expect(loadingMinutes(20, 1, "crate")).toBe(12);
    expect(loadingMinutes(7, 1, "crate")).toBe(4.2);
    expect(loadingMinutes(13, 3, "bulk")).toBe(1.5);
    expect(loadingMinutes(2, 3, "crate")).toBe(0.5);
    for (const quantity of [1, 2, 5, 9, 21, 40]) {
      expect(Number.isFinite(loadingMinutes(quantity, 2, "bulk"))).toBe(true);
    }
  });
});

describe("loading job", () => {
  it("starts with an expected duration", () => {
    const job = startLoading(cargo("cg-0001", 12), "port-dock-000", 3, "crate");
    expect(job.cargoId).toBe("cg-0001");
    expect(job.facilityId).toBe("port-dock-000");
    expect(job.quantity).toBe(12);
    expect(job.elapsedMinutes).toBe(0);
    expect(job.requiredMinutes).toBe(loadingMinutes(12, 3, "crate"));
    expect(job.requiredMinutes).toBe(2.4);
    expect(job.done).toBe(false);
    expect(loadingProgress(job)).toBe(0);
  });

  it("accumulates only forward time", () => {
    let job = startLoading(cargo("cg-0001", 12), "f", 3, "crate");
    job = advanceLoading(job, 1);
    expect(job.elapsedMinutes).toBeCloseTo(1, 6);
    expect(job.done).toBe(false);
    expect(loadingProgress(job)).toBeCloseTo(1 / 2.4, 6);
    job = advanceLoading(job, -5);
    expect(job.elapsedMinutes).toBeCloseTo(1, 6);
    job = advanceLoading(job, 0);
    expect(job.elapsedMinutes).toBeCloseTo(1, 6);
  });

  it("completes exactly once the time is up", () => {
    let job = startLoading(cargo("cg-0002", 4), "f", 1, "crate");
    job = advanceLoading(job, 1.1);
    expect(job.done).toBe(false);
    job = advanceLoading(job, 1.3);
    expect(job.elapsedMinutes).toBeCloseTo(job.requiredMinutes, 6);
    expect(job.done).toBe(true);
    expect(loadingProgress(job)).toBe(1);
    job = advanceLoading(job, 10);
    expect(job.elapsedMinutes).toBe(job.requiredMinutes);
    expect(job.done).toBe(true);
  });

  it("completes a bulk pile in one step", () => {
    const job = startLoading(cargo("cg-0003", 30), "f", 2, "bulk");
    expect(job.requiredMinutes).toBe(5.3);
    const partial = advanceLoading(job, 5);
    expect(partial.done).toBe(false);
    expect(advanceLoading(partial, 0.3).done).toBe(true);
  });

  it("shares nothing between jobs", () => {
    const a = startLoading(cargo("cg-a", 10), "f", 1, "bulk");
    const b = startLoading(cargo("cg-b", 10), "f", 1, "bulk");
    const progressed = advanceLoading(a, 2);
    expect(progressed.elapsedMinutes).toBeCloseTo(2, 6);
    expect(a.elapsedMinutes, "the source job is untouched").toBe(0);
    expect(b.elapsedMinutes).toBe(0);
    expect(a).not.toBe(b);
  });
});
