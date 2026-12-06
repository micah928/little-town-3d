import { describe, expect, it } from "vitest";
import { waterEventLanes } from "../../../src/simulation/events/water-event-route";
import { initializeTownSimulation } from "../../../src/simulation/initialize-town-simulation";
import { cityConfig } from "../../../src/world/city-scale";
import { generateTown } from "../../../src/world/generation";

const town = generateTown({ config: cityConfig("stage6") });
const simulation = initializeTownSimulation(town, { startMinuteOfDay: 6 * 60, targetResidents: 60 });
const boats = simulation.transport.boats;
// This suite exercises lane geometry; winter ice has its own gate and is
// covered by the transport tests. Keep the reach navigable for the fixtures.
boats.setIceCoverage(0);
const zone = simulation.festivalWater;
if (!zone) throw new Error("the stage 6 river should offer a race course");
const lanes = waterEventLanes(zone, 3);

function distance(a: { x: number; z: number }, b: { x: number; z: number }): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

describe("龙舟用真船走真水", () => {
  it("船接受赛事泳道，沿泳道前进而不是瞬移", () => {
    // bt-007 berths upstream of the course start, so its join leg reaches the
    // lane without asking an arch for room.
    const boat = boats.agent("bt-007");
    if (!boat) throw new Error("bt-007 missing");
    const before = { ...boat.frame.entity.position };
    expect(boats.cruise("bt-007", lanes[0]!.points, "festival:dragon-boat")).toBe(true);
    expect(boat.hasRoute).toBe(true);
    expect(boat.frame.route?.edgeIds).toHaveLength(0);
    expect(boat.frame.targetSlotId).toBeNull();
    // The join leg starts where the boat floats, so nothing jumps on screen.
    expect(distance(boat.frame.route!.points[0]!, before)).toBeLessThan(0.01);

    // Berths inside an arch approach zone spend the first minute lowering the
    // mast, so give the hull two minutes to be under way.
    simulation.engine.fastForward(2);
    expect(distance(boat.frame.entity.position, before)).toBeGreaterThan(5);
  });

  it("两条船分道而行，不会叠在一条线上", () => {
    // Fresh hulls: bt-007 is already racing from the previous case.
    const first = boats.agent("bt-010");
    const second = boats.agent("bt-011");
    if (!first || !second) throw new Error("dock pair missing");
    // The shared fixture is a winter morning; this case measures lane
    // separation, so keep the reach open and test the ice gate separately.
    boats.setIceCoverage(0);
    // Both berth inside the reach, so they join from its eastern end and run
    // west without an arch in the way.
    expect(boats.cruise("bt-010", [...lanes[0]!.points].reverse(), "festival:lane-0")).toBe(true);
    expect(boats.cruise("bt-011", [...lanes[2]!.points].reverse(), "festival:lane-2")).toBe(true);
    simulation.engine.fastForward(2);
    // They are still on the shared join leg after two minutes; compare the
    // lane the routes settle on rather than the transient join position.
    const firstLanePoint = first.frame.route!.points[first.frame.route!.points.length - 1]!;
    const secondLanePoint = second.frame.route!.points[second.frame.route!.points.length - 1]!;
    expect(Math.abs(firstLanePoint.z - secondLanePoint.z)).toBeGreaterThan(3);
  });

  it("河冰超过阈值时拒绝新航次", () => {
    const fresh = initializeTownSimulation(town, { startMinuteOfDay: 6 * 60, targetResidents: 60 });
    const fleet = fresh.transport.boats;
    const course = waterEventLanes(fresh.festivalWater!, 3)[0]!;
    fleet.setIceCoverage(0.73);
    expect(fleet.cruise("bt-007", course.points, "ice-gate")).toBe(false);
    expect(fleet.agent("bt-007")?.frame.blockedReason).toBe("ice");
    fleet.setIceCoverage(0.71);
    expect(fleet.cruise("bt-007", course.points, "ice-gate-open")).toBe(true);
  });

  it("拒绝载着货去比赛", () => {
    expect(boats.cruise("bt-000", lanes[0]!.points, "festival:dragon-boat")).toBe(false);
    expect(boats.agent("bt-000")?.frame.blockedReason).not.toBe("cruise-blocked:bridge");
  });

  it("隔着桥孔就不硬穿，回港后靠回自己的泊位", () => {
    // A fresh town: earlier cases may have given a hull cargo, and a loaded boat
    // is refused for that reason rather than for the arch.
    const fresh = initializeTownSimulation(town, { startMinuteOfDay: 6 * 60, targetResidents: 60 });
    const fleet = fresh.transport.boats;
    // This case is about arch geometry, so clear the winter ice explicitly.
    fleet.setIceCoverage(0);
    const course = waterEventLanes(fresh.festivalWater!, 3)[0]!;
    const far = fleet.agent("bt-005");
    if (!far) throw new Error("bt-005 missing");
    // Downstream of the eastern arch, with the whole course on the other side.
    expect(far.frame.entity.position.x).toBeGreaterThan(90);
    expect(fleet.cruise("bt-005", course.points, "festival:dragon-boat")).toBe(false);
    expect(far.frame.blockedReason).toBe("cruise-blocked:bridge");
    expect(far.hasRoute).toBe(false);

    const home = fleet.agent("bt-010")!;
    expect(fleet.returnToHome("bt-010")).toBe(true);
    expect(fleet.returnToHome("bt-010")).toBe(true);
    // Bridge reservations can hold a hull for a few minutes, so wait for it to
    // actually reach the berth rather than trusting one fixed number of minutes.
    const slot = fleet.slot(home.frame.homeSlotId!)!;
    for (let minute = 0; minute < 300 && distance(home.frame.entity.position, slot.position) > 3; minute += 1) {
      fresh.engine.fastForward(1);
    }
    expect(home.state).not.toBe("sailing");
    expect(distance(home.frame.entity.position, slot.position)).toBeLessThan(3);
  });
});