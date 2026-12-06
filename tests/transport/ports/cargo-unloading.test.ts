import { describe, expect, it } from "vitest";
import {
  advanceUnloading,
  startUnloading,
  unloadingMinutes,
} from "../../../src/simulation/ports/unloading-system";
import { loadingMinutes } from "../../../src/simulation/ports/loading-system";

describe("unloading time", () => {
  it("takes 15% longer than loading the same pile", () => {
    expect(unloadingMinutes(10, 1, "bulk")).toBe(4);
    expect(unloadingMinutes(10, 1, "crate")).toBe(6.9);
    expect(unloadingMinutes(10, 2, "bulk")).toBe(2);
    expect(unloadingMinutes(10, 4, "crate")).toBe(1.7);
    for (const quantity of [4, 9, 12, 30]) {
      for (const kind of ["bulk", "crate"] as const) {
        expect(unloadingMinutes(quantity, 2, kind), quantity + "/" + kind).toBeGreaterThanOrEqual(
          loadingMinutes(quantity, 2, kind),
        );
      }
    }
  });

  it("keeps the same floors as loading", () => {
    expect(unloadingMinutes(0, 3, "crate")).toBe(0.5);
    expect(unloadingMinutes(1, 10, "bulk")).toBe(0.5);
    expect(unloadingMinutes(10, 0, "bulk")).toBe(unloadingMinutes(10, 1, "bulk"));
  });
});

describe("unloading job", () => {
  it("starts with the expected duration", () => {
    const job = startUnloading("cg-0100", "port-bldg-0017", 24, 2, "crate");
    expect(job.cargoId).toBe("cg-0100");
    expect(job.facilityId).toBe("port-bldg-0017");
    expect(job.quantity).toBe(24);
    expect(job.requiredMinutes).toBe(unloadingMinutes(24, 2, "crate"));
    expect(job.requiredMinutes).toBe(8.3);
    expect(job.elapsedMinutes).toBe(0);
    expect(job.done).toBe(false);
  });

  it("finishes exactly at the required time", () => {
    let job = startUnloading("cg-0101", "f", 10, 1, "bulk");
    expect(job.requiredMinutes).toBe(4);
    job = advanceUnloading(job, 2);
    expect(job.done).toBe(false);
    expect(job.elapsedMinutes).toBeCloseTo(2, 6);
    job = advanceUnloading(job, 2);
    expect(job.done).toBe(true);
    expect(job.elapsedMinutes).toBe(job.requiredMinutes);
  });

  it("ignores negative time and clamps the tail", () => {
    let job = startUnloading("cg-0102", "f", 6, 1, "crate");
    expect(job.requiredMinutes).toBe(4.1);
    job = advanceUnloading(job, 4.2);
    expect(job.done).toBe(true);
    job = advanceUnloading(job, -3);
    expect(job.elapsedMinutes).toBe(job.requiredMinutes);
  });

  it("keeps separate jobs for separate cargo", () => {
    const first = startUnloading("cg-a", "f1", 8, 2, "bulk");
    const second = startUnloading("cg-b", "f2", 8, 2, "bulk");
    const finished = advanceUnloading(first, 10);
    expect(finished.done).toBe(true);
    expect(first.done, "the source job is untouched").toBe(false);
    expect(second.done).toBe(false);
    expect(second.facilityId).toBe("f2");
  });
});
