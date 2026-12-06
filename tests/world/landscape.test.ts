import { describe, it, expect } from "vitest";
import { generateTown } from "../../src/world/generation";

describe("landscape", () => {
  const world = generateTown({});

  it("generates props", () => {
    expect(world.props.length).toBeGreaterThan(0);
  });

  it("contains trees", () => {
    expect(world.props.some((p) => p.kind === "tree")).toBe(true);
  });

  it("contains street lamps", () => {
    expect(world.props.some((p) => p.kind === "lamp")).toBe(true);
  });

  it("props have finite positions", () => {
    for (const p of world.props) {
      expect(Number.isFinite(p.position.x)).toBe(true);
      expect(Number.isFinite(p.position.z)).toBe(true);
    }
  });

  it("deterministic", () => {
    const again = generateTown({});
    expect(JSON.stringify(world.props)).toBe(JSON.stringify(again.props));
  });
});
