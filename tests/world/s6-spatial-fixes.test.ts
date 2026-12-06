import { describe, expect, it } from "vitest";
import { cityConfig } from "../../src/world/city-scale";
import { generateTown } from "../../src/world/generation";
import { buildWalkNetwork } from "../../src/world/navigation/walk-network-generator";
import { auditTown, measureEaveRatios } from "../../src/world/spatial-audit";
import { buildWaterwayNetwork } from "../../src/world/waterway/waterway-generator";
import {
  EAVE_OVERHANG_FLOOR,
  EAVE_RATIO_CAP,
  MEDIAN_STREET_FULL_WIDTH,
  cappedEavesDepth,
  eaveOverhangLimitForWidth,
  eaveOverhangOf,
  streetFullWidth,
} from "../../src/data/styles/northern-song/street-config";
import {
  buildPropAvoidance,
  propBlocked,
  relieveDoorCorridors,
  type PropAvoidance,
} from "../../src/world/historical-props/street-prop-generator";
import type { TownProp } from "../../src/world/types";

const STREET_CLASSES = ["riverside", "alley", "connector", "market-main", "bridge-approach"] as const;

describe("S6 · 出檐比值封顶", () => {
  it("caps every street class at 0.20 of the full street width", () => {
    for (const streetClass of STREET_CLASSES) {
      const limit = eaveOverhangLimitForWidth(streetFullWidth(streetClass));
      expect(limit).toBeCloseTo(Math.max(EAVE_OVERHANG_FLOOR, streetFullWidth(streetClass) * EAVE_RATIO_CAP), 6);
      // 最肥的样式出檐也压到上限以内，且不低于 1.0 m 的绝对挑出下限。
      for (const styleDepth of [0.9, 1.2, 1.5]) {
        for (const form of ["overhang", "flush"] as const) {
          const depth = cappedEavesDepth(streetClass, styleDepth, form);
          const overhang = eaveOverhangOf(depth, form);
          expect(overhang).toBeLessThanOrEqual(limit + 1e-6);
          expect(overhang).toBeGreaterThanOrEqual(Math.min(EAVE_OVERHANG_FLOOR, eaveOverhangOf(styleDepth, form)) - 1e-6);
        }
      }
    }
  });

  it("falls back to the median street width when the frontage class is unknown", () => {
    const depth = cappedEavesDepth(undefined, 1.5, "overhang");
    expect(eaveOverhangOf(depth, "overhang")).toBeCloseTo(
      Math.max(EAVE_OVERHANG_FLOOR, MEDIAN_STREET_FULL_WIDTH * EAVE_RATIO_CAP),
      2
    );
  });

  it("keeps the generated town under the cap and above the floor", () => {
    const town = generateTown({ config: cityConfig("stage7") });
    const ratios = measureEaveRatios(town);
    expect(ratios.length).toBeGreaterThan(100);
    for (const row of ratios) {
      expect(row.overhang).toBeGreaterThanOrEqual(EAVE_OVERHANG_FLOOR - 1e-6);
      // eavesDepth 落位时按 3 位小数取整，比值可超上限 6e-5，故留 1e-3 容差。
      expect(row.ratio).toBeLessThanOrEqual(EAVE_RATIO_CAP + 1e-3);
    }
  });
});

describe("S6 · 树木与门口净空避让", () => {
  const avoidance: PropAvoidance = {
    solids: [{ minX: -5, maxX: 5, minZ: -5, maxZ: 5 }],
    doors: [{ x: 0, z: -5, dirX: 0, dirZ: -1 }],
  };

  it("rejects a canopy circle that touches a solid body", () => {
    expect(propBlocked("tree", 5.5, 0, 1, avoidance)).toBe(true);
    expect(propBlocked("tree", 9, 0, 1, avoidance)).toBe(false);
    // 可移动道具不参与树冠判定（审计把它们算作「可挪走」）。
    expect(propBlocked("wheelbarrow", 4.5, 0, 1, avoidance)).toBe(false);
  });

  it("rejects a trunk standing in a door corridor", () => {
    expect(propBlocked("tree", 0, -7, 1, avoidance)).toBe(true);
    expect(propBlocked("tree", 0, -12, 1, avoidance)).toBe(false);
  });

  it("nudges small gear out of a corridor without deleting or renaming it", () => {
    const props: TownProp[] = [
      { id: "sprop-0001", kind: "wheelbarrow", position: { x: 0.5, y: 0, z: -6 }, rotation: 0, scale: 1, variant: 0 },
    ];
    const [moved] = relieveDoorCorridors(props, avoidance);
    expect(moved.id).toBe("sprop-0001");
    expect(moved.kind).toBe("wheelbarrow");
    expect(Math.abs(moved.position.x - 0.5)).toBeGreaterThan(0.5);
    // 挪出走廊后不再被门洞判据扣住（同一算式、同一半径表）。
    expect(propBlocked("bush", moved.position.x, moved.position.z, 1, avoidance)).toBe(false);
  });

  it("leaves furniture that cannot clear the corridor where it stands", () => {
    const props: TownProp[] = [
      { id: "cprop-0007", kind: "awning-stall", position: { x: 0, y: 0, z: -5.6 }, rotation: 0, scale: 1, variant: 0 },
    ];
    const [kept] = relieveDoorCorridors(props, avoidance);
    expect(kept.position).toEqual(props[0].position);
  });

  it("builds one solid per building body and one door corridor per entrance", () => {
    const town = generateTown({ config: cityConfig("stage6") });
    const built = buildPropAvoidance(town.buildings);
    expect(built.doors.length).toBe(town.buildings.length);
    expect(built.solids.length).toBeGreaterThanOrEqual(town.buildings.length);
  });
});

describe("S6 · 泊位避让桥面", () => {
  const town = generateTown({ config: cityConfig("stage7") });

  it("keeps every泊位 out of the three桥 deck projections while the码头 itself stays", () => {
    const CLEARANCE = 1;
    const bridges = town.bridges ?? [];
    expect(bridges).toHaveLength(3);
    // 码头是船夫与码头搬运工的工作点，删一个码头就少一组岗位，所以只撤泊位、留码头。
    expect(town.docks ?? []).toHaveLength(23);
    const slots = buildWaterwayNetwork(town).network.slots;
    expect(slots.length).toBeGreaterThan(0);
    for (const slot of slots) {
      const cos = Math.cos(slot.berth.heading);
      const sin = Math.sin(slot.berth.heading);
      const halfWidth = slot.berth.berthWidth / 2;
      const halfLength = slot.berth.berthLength / 2;
      const box = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
      for (const [lx, lz] of [
        [-halfWidth, -halfLength],
        [halfWidth, -halfLength],
        [halfWidth, halfLength],
        [-halfWidth, halfLength],
      ]) {
        const x = slot.berth.position.x + lx * cos + lz * sin;
        const z = slot.berth.position.z - lx * sin + lz * cos;
        box.minX = Math.min(box.minX, x);
        box.maxX = Math.max(box.maxX, x);
        box.minZ = Math.min(box.minZ, z);
        box.maxZ = Math.max(box.maxZ, z);
      }
      for (const bridge of bridges) {
        const deck = {
          minX: bridge.center.x - bridge.deckWidth / 2 - CLEARANCE,
          maxX: bridge.center.x + bridge.deckWidth / 2 + CLEARANCE,
          minZ: Math.min(bridge.start.z, bridge.end.z) - CLEARANCE,
          maxZ: Math.max(bridge.start.z, bridge.end.z) + CLEARANCE,
        };
        const apart =
          box.maxX <= deck.minX || box.minX >= deck.maxX || box.maxZ <= deck.minZ || box.minZ >= deck.maxZ;
        expect(apart).toBe(true);
      }
    }
  });

  it("leaves no bridge-river-seam error on the generated town", () => {
    const issues = auditTown({
      town,
      walkNetwork: buildWalkNetwork(town).network,
      waterway: buildWaterwayNetwork(town).network,
    });
    const errors = issues.filter((issue) => issue.code === "bridge-river-seam" && issue.severity === "error");
    expect(errors).toHaveLength(0);
    expect(issues.filter((issue) => issue.code === "tree-in-building")).toHaveLength(0);
  });
});
