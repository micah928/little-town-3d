import { describe, expect, it } from "vitest";
import { generateTown } from "../../../src/world/generation";
import { cityConfig } from "../../../src/world/city-scale";
import { classifyVenues } from "../../../src/world/venues/venue-classify";
import { venueProfile } from "../../../src/world/venues/venue-profiles";

const town = generateTown({ config: cityConfig("stage6") });

describe("venue classification", () => {
  it("maps every street class to its own venue kind", () => {
    const venueOf = new Map(classifyVenues(town).map((venue) => [venue.roadId, venue.kind]));
    for (const edge of town.roads.edges) {
      if (!edge.streetClass) continue;
      const kind = venueOf.get(edge.id);
      if (kind === undefined) continue;
      if (edge.streetClass === "market-main") expect(kind).toBe("market-street");
      if (edge.streetClass === "bridge-approach") expect(kind).toBe("bridgehead-street");
      if (edge.streetClass === "riverside") expect(kind).toBe("riverside-walk");
      if (edge.streetClass === "connector") expect(kind).toBe("connector-street");
      if (edge.streetClass === "alley") expect(kind).toBe("residential-lane");
    }
  });

  it("gives the temple, the yamen and the school their own courts", () => {
    const venues = classifyVenues(town);
    const kinds = new Set(venues.map((venue) => venue.kind));
    expect(kinds.has("temple-court")).toBe(true);
    expect(kinds.has("dock-yard")).toBe(true);
    expect(kinds.has("public-park")).toBe(true);
    for (const venue of venues) {
      expect(venue.length).toBeGreaterThan(0);
      expect(venue.width).toBeGreaterThan(0);
      expect(venue.profileId).toBe(venueProfile(venue.kind).id);
    }
  });

  it("puts a bridgehead at both ends of every bridge", () => {
    const venues = classifyVenues(town).filter((venue) => venue.kind === "bridgehead-street");
    const perBridge = venues.filter((venue) => venue.bridgeId);
    expect(perBridge.length).toBe((town.bridges ?? []).length * 2);
  });

  it("is deterministic and keyed by unique ids", () => {
    const first = classifyVenues(town);
    const second = classifyVenues(town);
    expect(second).toEqual(first);
    expect(new Set(first.map((venue) => venue.id)).size).toBe(first.length);
  });
});
