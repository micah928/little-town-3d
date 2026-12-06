import { describe, expect, it } from "vitest";
import { planParticipation, mayJoinFestival, type ParticipationCandidate } from "../../../src/simulation/events/event-participation";
import type { CityEventCategory } from "../../../src/simulation/events/event-types";

const SEED = "little-town-001";

function crowd(count: number, overrides: (index: number) => Partial<ParticipationCandidate> = () => ({})): ParticipationCandidate[] {
  return Array.from({ length: count }, (_, index) => ({
    residentId: `res-${String(index).padStart(4, "0")}`,
    householdId: `h-${String(index % 60).padStart(3, "0")}`,
    lifeStage: index % 7 === 0 ? "child" : index % 11 === 0 ? "elder" : "adult",
    home: { x: (index % 20) * 5, z: Math.floor(index / 20) * 5 },
    available: index % 5 !== 0,
    ...overrides(index),
  })) as ParticipationCandidate[];
}

function options(category: CityEventCategory = "festival") {
  return { seed: SEED, eventId: "event-1", category, venue: { x: 0, z: 0 }, capacity: 480, spots: 3, durationMinutes: 480 } as const;
}

describe("谁会去看灯", () => {
  it("按场地容量与空闲人口份额封顶，不会全城出行", () => {
    const plan = planParticipation(options(), crowd(400));
    // 480 座 × 0.6 = 288；空闲 320 人 × 0.28 = 90；硬上限 200 → 90
    expect(plan.attendanceCap).toBe(90);
    expect(plan.participants).toHaveLength(90);
    expect(plan.participants.length).toBeLessThan(400);
    expect(plan.available).toBe(320);
  });

  it("同 seed 同名单，换 seed 换人", () => {
    const residents = crowd(200);
    const first = planParticipation(options(), residents);
    const second = planParticipation(options(), residents);
    expect(second.participants).toEqual(first.participants);
    const other = planParticipation({ ...options(), seed: "another-town" }, residents);
    expect(other.participants.map((entry) => entry.residentId)).not.toEqual(first.participants.map((entry) => entry.residentId));
  });

  it("有职责的人必须到场，没空的人不自愿参加", () => {
    const residents = crowd(120, (index) => {
      if (index === 3) return { available: false, dutyRole: "organizer" };
      if (index === 4) return { available: false };
      return {};
    });
    const plan = planParticipation({ ...options(), capacity: 20, spots: 2 }, residents);
    const ids = plan.participants.map((entry) => entry.residentId);
    expect(ids).toContain("res-0003");
    expect(ids).not.toContain("res-0004");
    expect(plan.participants.find((entry) => entry.residentId === "res-0003")!.role).toBe("organizer");
  });

  it("同户同组：一家人站同一处、同一波出发", () => {
    const plan = planParticipation({ ...options(), capacity: 200, maxParticipants: 200 }, crowd(240));
    const byHousehold = new Map<string, typeof plan.participants>();
    for (const participant of plan.participants) {
      const list = byHousehold.get(participant.householdId) ?? [];
      list.push(participant);
      byHousehold.set(participant.householdId, list);
    }
    expect(byHousehold.size).toBeGreaterThan(1);
    for (const list of byHousehold.values()) {
      const spots = new Set(list.map((entry) => entry.spotIndex));
      const offsets = new Set(list.map((entry) => entry.arrivalOffsetMinutes));
      expect(spots.size).toBe(1);
      expect(offsets.size).toBe(1);
      expect([...spots][0]).toBeGreaterThanOrEqual(0);
      expect([...spots][0]).toBeLessThan(3);
    }
  });

  it("分批进场：波次错开且不超过时长的一成二", () => {
    const plan = planParticipation({ ...options(), capacity: 400, maxParticipants: 400 }, crowd(400));
    const offsets = [...new Set(plan.groups.map((group) => group.arrivalOffsetMinutes))].sort((a, b) => a - b);
    expect(offsets.length).toBeGreaterThanOrEqual(3);
    expect(offsets[0]).toBeLessThanOrEqual(3);
    expect(offsets[offsets.length - 1]).toBeLessThanOrEqual(58);
  });

  it("市集来的是顾客，节庆来的是参与者，另有表演者", () => {
    const residents = crowd(200);
    const market = planParticipation({ ...options("market"), capacity: 200, maxParticipants: 60 }, residents);
    expect(market.participants.some((entry) => entry.role === "visitor")).toBe(true);
    const festival = planParticipation({ ...options("festival"), capacity: 200, maxParticipants: 60, performers: 2 }, residents);
    expect(festival.participants.some((entry) => entry.role === "participant")).toBe(true);
    expect(festival.participants.filter((entry) => entry.role === "performer")).toHaveLength(2);
  });

  it("太远的人不去，作息里上班上学的人也不算空闲", () => {
    const far = crowd(10, () => ({ home: { x: 900, z: 0 } }));
    const plan = planParticipation({ ...options(), capacity: 200, maxParticipants: 50 }, far);
    expect(plan.participants).toHaveLength(0);
    expect(plan.reason).toBe("no-candidates");
    expect(mayJoinFestival("working")).toBe(false);
    expect(mayJoinFestival("studying")).toBe(false);
    expect(mayJoinFestival("eating")).toBe(true);
    expect(mayJoinFestival("resting")).toBe(true);
  });
});
