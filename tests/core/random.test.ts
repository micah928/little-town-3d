import { describe, it, expect } from "vitest";
import { hashString, seededRandom, seededFloat, seededInt } from "../../src/core/random";

describe("hashString", () => {
  it("is deterministic", () => {
    expect(hashString("resident-001")).toBe(hashString("resident-001"));
  });
  it("returns different values for different inputs", () => {
    expect(hashString("a")).not.toBe(hashString("b"));
  });
  it("returns a non-negative 32-bit unsigned integer", () => {
    const h = hashString("anything");
    expect(h).toBeGreaterThanOrEqual(0);
    expect(h).toBeLessThanOrEqual(0xffffffff);
    expect(Number.isInteger(h)).toBe(true);
  });
});

describe("seededRandom", () => {
  it("same seed produces same sequence", () => {
    const a = seededRandom("town-seed");
    const b = seededRandom("town-seed");
    for (let i = 0; i < 10; i++) {
      expect(a()).toBe(b());
    }
  });
  it("different seeds produce different sequences", () => {
    const a = seededRandom("seed-A");
    const b = seededRandom("seed-B");
    const seqA = Array.from({ length: 5 }, () => a());
    const seqB = Array.from({ length: 5 }, () => b());
    expect(seqA).not.toEqual(seqB);
  });
  it("values are in [0, 1)", () => {
    const rng = seededRandom("range");
    for (let i = 0; i < 1000; i++) {
      const v = rng();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
  it("produces a continuing sequence across many calls", () => {
    const rng = seededRandom("continuity");
    const values = Array.from({ length: 100 }, () => rng());
    // Sequence must not get stuck
    expect(new Set(values).size).toBeGreaterThan(50);
  });
});

describe("seededFloat / seededInt", () => {
  it("float respects [min, max) range", () => {
    for (let i = 0; i < 200; i++) {
      const v = seededFloat("f-" + i, 5, 10);
      expect(v).toBeGreaterThanOrEqual(5);
      expect(v).toBeLessThan(10);
    }
  });
  it("int respects [min, max] inclusive", () => {
    for (let i = 0; i < 200; i++) {
      const v = seededInt("i-" + i, 1, 6);
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(6);
      expect(Number.isInteger(v)).toBe(true);
    }
  });
});
