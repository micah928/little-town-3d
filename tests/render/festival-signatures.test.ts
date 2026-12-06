import { describe, expect, it } from "vitest";
import { planFestivalSignatures, SIGNATURE_LIMIT } from "../../src/render/events/festival-signatures";

const festival = (id: string, status = "active") => ({
  id,
  definitionId: `festival:${id}`,
  category: "festival" as const,
  status,
  venueId: "edge-015",
});

const centre = () => ({ x: 26, z: -8 });

describe("planFestivalSignatures", () => {
  it("gives every one of the ten festivals its own prop family", () => {
    const ids = [
      "new-years-eve",
      "new-year",
      "lantern-festival",
      "dragon-boat",
      "mid-autumn",
      "qingming",
      "qixi",
      "ghost-festival",
      "double-ninth",
      "winter-solstice",
    ];
    const signatures = planFestivalSignatures({ events: ids.map((id) => festival(id)), venueCentre: centre });
    expect(signatures).toHaveLength(23);
    for (const id of ids) {
      const own = signatures.filter((entry) => entry.eventId === id);
      expect(own.length).toBeGreaterThanOrEqual(2);
      expect(new Set(own.map((entry) => entry.kind)).size).toBeGreaterThanOrEqual(2);
    }
  });

  it("puts water-festival props on both banks even without a road centre", () => {
    const dragonBoat = { ...festival("dragon-boat"), venueId: "water:race-course" };
    const signatures = planFestivalSignatures({
      events: [dragonBoat],
      venueCentre: () => null,
      bankCentres: [{ x: 26, z: -8 }, { x: 26, z: 45 }],
    });
    expect(signatures).toHaveLength(2);
    expect(Math.min(...signatures.map((entry) => entry.z))).toBeLessThan(0);
    expect(Math.max(...signatures.map((entry) => entry.z))).toBeGreaterThan(40);
  });

  it("ignores closed events and caps the total", () => {
    expect(planFestivalSignatures({ events: [festival("mid-autumn", "completed")], venueCentre: centre })).toEqual([]);
    const many = Array.from({ length: 30 }, (_, index) => festival("mid-autumn", `active-${index}`));
    expect(planFestivalSignatures({ events: many, venueCentre: centre })).toHaveLength(0);
    const active = Array.from({ length: 30 }, (_, index) => ({ ...festival("mid-autumn"), id: `evt-${index}` }));
    expect(planFestivalSignatures({ events: active, venueCentre: centre }).length).toBeLessThanOrEqual(SIGNATURE_LIMIT);
  });
});
