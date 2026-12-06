import { describe, expect, it } from "vitest";
import { planHouseholdVisits, type HouseholdVisitCandidate } from "../../../src/simulation/events/festival-visits";

const spot = (id: string) => ({ locationId: id, nodeId: `node-${id}`, position: { x: 0, z: 0 } });
const household = (id: string, patch: Partial<HouseholdVisitCandidate> = {}): HouseholdVisitCandidate => ({
  householdId: id,
  spot: spot(`loc-${id}`),
  available: true,
  hasAdult: true,
  duty: false,
  ...patch,
});

describe("拜年走的是真实家庭，不是随机点", () => {
  it("给每个访客户配一个主家，并按主家索引排座位", () => {
    const plan = planHouseholdVisits({
      seed: "seed",
      eventId: "evt-new-year",
      venueSpotCount: 10,
      guestHouseholds: ["guest-a", "guest-b"],
      households: [household("guest-a"), household("guest-b"), household("host-a"), household("host-b"), household("host-c")],
    });
    expect(plan).not.toBeNull();
    expect(plan!.hostHouseholds).toHaveLength(2);
    expect(plan!.assignments).toHaveLength(2);
    for (const assignment of plan!.assignments) {
      expect(plan!.hostHouseholds).toContain(assignment.hostHouseholdId);
      expect(assignment.hostHouseholdId).not.toBe(assignment.guestHouseholdId);
      expect(assignment.spotIndex).toBeGreaterThanOrEqual(10);
      expect(assignment.spotIndex).toBeLessThan(10 + plan!.hostSpots.length);
    }
  });

  it("无成年人、当值或不在家的户不能当主家，访客户也不能当自己的主家", () => {
    const plan = planHouseholdVisits({
      seed: "seed",
      eventId: "evt-new-year",
      venueSpotCount: 4,
      guestHouseholds: ["guest-a", "guest-b"],
      households: [
        household("guest-a"),
        household("guest-b"),
        household("no-adult", { hasAdult: false }),
        household("on-duty", { duty: true }),
        household("away", { available: false }),
        household("host-a"),
      ],
    });
    expect(plan!.hostHouseholds).toEqual(["host-a"]);
    expect(plan!.assignments.every((entry) => entry.hostHouseholdId === "host-a")).toBe(true);
  });

  it("同一输入结果稳定；没有访客或主家返回 null", () => {
    const input = {
      seed: "seed",
      eventId: "evt-new-year",
      venueSpotCount: 3,
      guestHouseholds: ["guest-a", "guest-b"],
      households: [household("guest-a"), household("guest-b"), household("host-a"), household("host-b")],
    };
    expect(planHouseholdVisits(input)).toEqual(planHouseholdVisits(input));
    expect(planHouseholdVisits({ ...input, guestHouseholds: [] })).toBeNull();
    expect(planHouseholdVisits({ ...input, households: [household("guest-a")] })).toBeNull();
  });
});