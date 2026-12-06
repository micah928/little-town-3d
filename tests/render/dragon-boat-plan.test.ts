import { describe, expect, it } from "vitest";
import { DRAGON_BOAT_CAPACITY, DRAGON_SEATS_PER_SIDE, planDragonBoats } from "../../src/render/boats/dragon-boat-plan";

const fleet = [
  { boatId: "bt-000", type: "caochuan" },
  { boatId: "bt-001", type: "freighter" },
  { boatId: "bt-002", type: "passenger" },
  { boatId: "bt-003", type: "combo" },
];

describe("dragon boat plan", () => {
  it("dresses only the boats that are racing", () => {
    const poses = planDragonBoats(fleet, ["bt-002", "bt-000"]);
    expect(poses.map((pose) => pose.boatId)).toEqual(["bt-000", "bt-002"]);
    expect(planDragonBoats(fleet, []).length).toBe(0);
  });

  it("puts the head on the bow and the tail on the stern", () => {
    const [caochuan] = planDragonBoats(fleet, ["bt-000"]);
    expect(caochuan.length).toBe(18);
    expect(caochuan.beam).toBe(4.6);
    expect(caochuan.head.z).toBeCloseTo(18 * 0.46, 5);
    expect(caochuan.tail.z).toBeCloseTo(-18 * 0.44, 5);
    expect(caochuan.head.z).toBeGreaterThan(caochuan.length * 0.4);
    expect(caochuan.tail.z).toBeLessThan(-caochuan.length * 0.4);
    expect(caochuan.head.scale).toBeGreaterThan(1);
  });

  it("seats four rowers a side, mirrored about the keel, stern to bow", () => {
    const [pose] = planDragonBoats(fleet, ["bt-001"]);
    expect(pose.seats.length).toBe(DRAGON_SEATS_PER_SIDE * 2);
    const left = pose.seats.filter((seat) => seat.side < 0);
    const right = pose.seats.filter((seat) => seat.side > 0);
    expect(left.length).toBe(DRAGON_SEATS_PER_SIDE);
    expect(right.length).toBe(DRAGON_SEATS_PER_SIDE);
    for (const seat of left) {
      expect(right.some((other) => Math.abs(other.x + seat.x) < 1e-9 && Math.abs(other.z - seat.z) < 1e-9)).toBe(true);
    }
    const zs = pose.seats.map((seat) => seat.z);
    expect(Math.max(...zs)).toBeCloseTo(pose.length * 0.2, 5);
    expect(Math.min(...zs)).toBeLessThan(0);
  });

  it("runs one lacquered stripe along each side", () => {
    const [pose] = planDragonBoats(fleet, ["bt-003"]);
    expect(pose.stripes.length).toBe(2);
    const [left, right] = pose.stripes;
    expect(left.x).toBeCloseTo(-pose.beam * 0.47, 5);
    expect(right.x).toBeCloseTo(pose.beam * 0.47, 5);
    expect(left.sz).toBeCloseTo(pose.length * 0.72, 5);
    expect(left.y).toBeGreaterThan(0);
  });

  it("carries a drummer, a drum and two stable team flags per hull", () => {
    const [pose] = planDragonBoats(fleet, ["bt-001"]);
    expect(pose.drum.z).toBeGreaterThan(0);
    expect(pose.drummer.z).toBeGreaterThan(pose.drum.z);
    expect(pose.drummer.z).toBeLessThan(pose.length * 0.25);
    expect(pose.flags).toHaveLength(2);
    expect(pose.flags[0].x).toBeCloseTo(-pose.beam * 0.42, 5);
    expect(pose.flags[1].x).toBeCloseTo(pose.beam * 0.42, 5);
    expect(pose.flags[0].variant).toBe(pose.flags[1].variant);
    expect(pose.flags[0].variant).toBeGreaterThanOrEqual(0);
    expect(pose.flags[0].variant).toBeLessThan(4);
    const again = planDragonBoats(fleet, ["bt-001"])[0];
    expect(again.flags[0].variant).toBe(pose.flags[0].variant);
  });

  it("caps the fleet and skips boat types it cannot dress", () => {
    const many = Array.from({ length: 10 }, (_, index) => ({ boatId: "bt-" + index, type: "caochuan" }));
    const poses = planDragonBoats(many, many.map((boat) => boat.boatId));
    expect(poses.length).toBe(DRAGON_BOAT_CAPACITY);
    const mixed = planDragonBoats([{ boatId: "bt-999", type: "river-monster" }], ["bt-999"]);
    expect(mixed.length).toBe(0);
  });
});
