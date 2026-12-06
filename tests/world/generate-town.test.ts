import { describe, it, expect } from "vitest";
import { generateTown, validateWorld } from "../../src/world/generation";
import { boundsContain } from "../../src/world/coordinates/bounds";

describe("generateTown", () => {
  it("is deterministic for same seed", () => {
    const a = generateTown({});
    const b = generateTown({});
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("different seeds produce different worlds", () => {
    const a = generateTown({ config: { seed: "seed-A" } });
    const b = generateTown({ config: { seed: "seed-B" } });
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(b));
  });

  it("produces a valid world", () => {
    const w = generateTown({});
    const v = validateWorld(w);
    expect(v.valid).toBe(true);
    expect(v.errors).toEqual([]);
  });

  it("all buildings are within town bounds", () => {
    const w = generateTown({});
    for (const b of w.buildings) {
      expect(boundsContain(w.bounds, b.position.x, b.position.z, -5)).toBe(true);
    }
  });

  it("JSON-serializable (no functions/circular refs)", () => {
    const w = generateTown({});
    const json = JSON.stringify(w);
    expect(json.length).toBeGreaterThan(0);
    const parsed = JSON.parse(json);
    expect(parsed.buildings.length).toBe(w.buildings.length);
  });

  it("no NaN/Infinity anywhere", () => {
    const w = generateTown({});
    const json = JSON.stringify(w);
    expect(json).not.toContain("NaN");
    expect(json).not.toContain("Infinity");
  });

  it("has referential integrity", () => {
    const w = generateTown({});
    const blockIds = new Set(w.blocks.map((b) => b.id));
    const parcelIds = new Set(w.parcels.map((p) => p.id));
    for (const p of w.parcels) expect(blockIds.has(p.blockId)).toBe(true);
    for (const b of w.buildings) expect(parcelIds.has(b.parcelId)).toBe(true);
    for (const b of w.blocks) {
      for (const pid of b.parcelIds) expect(parcelIds.has(pid)).toBe(true);
    }
  });

  it("respects parkChance (some worlds have parks)", () => {
    let sawPark = false;
    for (let i = 0; i < 10; i++) {
      const w = generateTown({ config: { seed: "park-seed-" + i } });
      if (w.greenSpaces.length > 0) { sawPark = true; break; }
    }
    expect(sawPark).toBe(true);
  });
});
