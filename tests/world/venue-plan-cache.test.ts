import { describe, expect, it } from "vitest";
import { cityConfig } from "../../src/world/city-scale";
import { generateTown } from "../../src/world/generation";
import { venueDressingFor } from "../../src/world/venues/venue-plan-cache";
import { planVenueDressing } from "../../src/world/venues/venue-dressing";

describe("venue dressing plan cache", () => {
  it("returns the same plan for the same world and a fresh one per world", () => {
    const world = generateTown({ config: cityConfig("stage6") });
    const first = venueDressingFor(world);
    const second = venueDressingFor(world);
    expect(second).toBe(first);
    expect(first.venues.length).toBe(planVenueDressing(world).venues.length);
    const other = generateTown({ config: cityConfig("stage6") });
    expect(venueDressingFor(other)).not.toBe(first);
  });
});