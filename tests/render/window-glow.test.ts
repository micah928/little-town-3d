import { describe, expect, it } from "vitest";
import type { HistoricalArchetype } from "../../src/data/styles/northern-song/architecture-config";
import {
  WINDOW_GLOW_KIND_WEIGHTS,
  WINDOW_GLOW_TIERS,
  addWindowGlow,
  buildWindowGlowGeometry,
  childWindowGlowFrame,
  createWindowGlowFrame,
  createWindowGlowSink,
  glowQuad,
  planWindowGlow,
  windowGlowTint,
  type WindowGlowAnchor,
} from "../../src/render/traditional-buildings/window-glow";

/** 一扇朝 +z 的临街窗：宽 1.2 m、高 0.96 m，光面在局部 z = 4。 */
const FRONT: WindowGlowAnchor = { x: 0, y: 1.6, z: 4, width: 1.2, height: 0.96, axis: "z", facing: 1 };

function litWindows(archetype: HistoricalArchetype, count = 300): number {
  const frame = createWindowGlowFrame(0, 0, 0);
  let lit = 0;
  for (let index = 0; index < count; index += 1) {
    if (planWindowGlow("4242", "bldg-0001", archetype, "storey", index, frame, FRONT)) lit += 1;
  }
  return lit;
}

describe("window-glow tier table", () => {
  it("covers the twelve archetypes and lights the trading ones the most", () => {
    expect(Object.keys(WINDOW_GLOW_TIERS).sort()).toEqual(
      [
        "courtyard-mansion",
        "house",
        "inn",
        "pharmacy",
        "restaurant",
        "school",
        "storefront",
        "teahouse",
        "temple",
        "warehouse",
        "workshop",
        "yamen",
      ].sort()
    );
    expect(WINDOW_GLOW_TIERS.restaurant.lit).toBeGreaterThan(WINDOW_GLOW_TIERS.house.lit);
    expect(WINDOW_GLOW_TIERS.warehouse.lit).toBeLessThan(WINDOW_GLOW_TIERS.storefront.lit);
    for (const tier of Object.values(WINDOW_GLOW_TIERS)) {
      expect(tier.lit).toBeGreaterThan(0);
      expect(tier.lit).toBeLessThanOrEqual(1);
      expect(tier.kelvin[0]).toBeGreaterThanOrEqual(2400);
      expect(tier.kelvin[1]).toBeLessThanOrEqual(3800);
      expect(tier.kelvin[0]).toBeLessThanOrEqual(tier.kelvin[1]);
    }
    for (const weight of Object.values(WINDOW_GLOW_KIND_WEIGHTS)) {
      expect(weight).toBeGreaterThan(0);
      expect(weight).toBeLessThanOrEqual(1);
    }
  });

  it("lights far more restaurant windows than house or warehouse windows", () => {
    const restaurant = litWindows("restaurant");
    const house = litWindows("house");
    const warehouse = litWindows("warehouse");
    expect(restaurant).toBeGreaterThan(house + 100);
    expect(house).toBeGreaterThan(warehouse);
    expect(warehouse).toBeLessThan(120);
  });
});

describe("window-glow colour", () => {
  it("runs from warm oil light to nearly white night-watch light", () => {
    const warm = windowGlowTint(2400);
    const middle = windowGlowTint(3000);
    const cool = windowGlowTint(3800);
    expect(warm[0]).toBeGreaterThan(warm[1]);
    expect(warm[1]).toBeGreaterThan(warm[2]);
    expect(middle[2]).toBeGreaterThan(warm[2]);
    expect(middle[2]).toBeLessThan(cool[2]);
    // #e8eef2 在线性空间仍有约 0.08 的通道差，但已经明显是暖白而不是油灯橙。
    expect(Math.abs(cool[0] - cool[2])).toBeLessThan(0.1);
    // 线性空间：八位色值 255 必须映射到 1，128 必须落在 0.2 附近而不是 0.5。
    for (const channel of [...warm, ...middle, ...cool]) {
      expect(channel).toBeGreaterThan(0);
      expect(channel).toBeLessThanOrEqual(1);
    }
    expect(windowGlowTint(2000)).toEqual(windowGlowTint(2400));
    expect(windowGlowTint(5000)).toEqual(windowGlowTint(3800));
  });
});

describe("window-glow placement", () => {
  it("turns a local +z face into a world +x face after a quarter turn", () => {
    const frame = createWindowGlowFrame(10, 20, Math.PI / 2);
    const quad = glowQuad(frame, FRONT, [1, 1, 1], 1);
    expect(quad.x).toBeCloseTo(14, 6);
    expect(quad.z).toBeCloseTo(20, 6);
    expect(quad.nx).toBeCloseTo(1, 6);
    expect(quad.nz).toBeCloseTo(0, 6);
    // 光面必须落在建筑外侧：位移与法线同向。
    expect((quad.x - frame.x) * quad.nx + (quad.z - frame.z) * quad.nz).toBeGreaterThan(0);
  });

  it("points a side window out along its own wall", () => {
    const frame = createWindowGlowFrame(3, 3, 0);
    const left = glowQuad(frame, { ...FRONT, x: -2.5, z: 1, axis: "x", facing: -1 }, [1, 1, 1], 1);
    const right = glowQuad(frame, { ...FRONT, x: 2.5, z: 1, axis: "x", facing: 1 }, [1, 1, 1], 1);
    expect(left.nx).toBeCloseTo(-1, 6);
    expect(right.nx).toBeCloseTo(1, 6);
    expect(left.nx * (left.x - frame.x)).toBeGreaterThan(0);
    expect(right.nx * (right.x - frame.x)).toBeGreaterThan(0);
  });

  it("composes a wing frame out of the building frame", () => {
    const building = createWindowGlowFrame(5, 5, Math.PI / 2);
    const wing = childWindowGlowFrame(building, 2, 0, -Math.PI / 2);
    const quad = glowQuad(wing, { ...FRONT, x: 0, z: 1 }, [1, 1, 1], 1);
    expect(quad.x).toBeCloseTo(5, 6);
    expect(quad.z).toBeCloseTo(4, 6);
    expect(quad.nz).toBeCloseTo(1, 6);
  });

  it("keeps brightness and tint inside the linear colour range", () => {
    const frame = createWindowGlowFrame(0, 0, 0);
    const quad = glowQuad(frame, FRONT, windowGlowTint(2400), 0.8);
    expect(quad.r).toBeCloseTo(windowGlowTint(2400)[0] * 0.8, 9);
    for (const channel of [quad.r, quad.g, quad.b]) {
      expect(channel).toBeGreaterThan(0);
      expect(channel).toBeLessThanOrEqual(1);
    }
  });
});

describe("window-glow determinism", () => {
  it("gives the same window the same answer for the same seed and building", () => {
    const frame = createWindowGlowFrame(12, -4, 0.7);
    const once = planWindowGlow("4242", "bldg-0007", "inn", "storey", 3, frame, FRONT);
    const twice = planWindowGlow("4242", "bldg-0007", "inn", "storey", 3, frame, FRONT);
    expect(once).toEqual(twice);
  });

  it("changes the answer with the seed, the building and the window index", () => {
    const frame = createWindowGlowFrame(0, 0, 0);
    const signature = (seed: string, buildingId: string): string => {
      const sink = createWindowGlowSink(seed, buildingId, "storefront", []);
      for (let index = 0; index < 48; index += 1) addWindowGlow(sink, "storey", frame, FRONT);
      return sink.quads.map((quad) => `${quad.r.toFixed(5)}`).join(",");
    };
    expect(signature("4242", "bldg-0001")).not.toBe(signature("9001", "bldg-0001"));
    expect(signature("4242", "bldg-0001")).not.toBe(signature("4242", "bldg-0002"));
    expect(signature("4242", "bldg-0001")).toBe(signature("4242", "bldg-0001"));
  });

  it("numbers windows per kind, so one kind never shifts another kind", () => {
    const frame = createWindowGlowFrame(0, 0, 0);
    const alone = createWindowGlowSink("4242", "bldg-0001", "inn", []);
    for (let index = 0; index < 20; index += 1) addWindowGlow(alone, "storey", frame, FRONT);
    const side: WindowGlowAnchor = { ...FRONT, x: -2.5, axis: "x", facing: -1, width: 2.4, height: 2 };
    const mixed = createWindowGlowSink("4242", "bldg-0001", "inn", []);
    for (let index = 0; index < 20; index += 1) {
      addWindowGlow(mixed, "side", frame, side);
      addWindowGlow(mixed, "storey", frame, FRONT);
    }
    const storeys = (sink: typeof alone): number[] =>
      sink.quads.filter((quad) => quad.height === FRONT.height).map((quad) => quad.r);
    expect(mixed.next.storey).toBe(20);
    expect(mixed.next.side).toBe(20);
    expect(storeys(mixed)).toEqual(storeys(alone));
  });
});

describe("window-glow geometry", () => {
  it("packs one quad into two triangles with horizontal unit normals", () => {
    const frame = createWindowGlowFrame(4, -6, 0.35);
    const sink = createWindowGlowSink("4242", "bldg-0001", "inn", []);
    for (let index = 0; index < 40; index += 1) addWindowGlow(sink, "storey", frame, FRONT);
    expect(sink.quads.length).toBeGreaterThan(0);
    expect(sink.quads.length).toBeLessThan(40);
    const geometry = buildWindowGlowGeometry(sink.quads);
    expect(geometry).not.toBeNull();
    const position = geometry!.getAttribute("position");
    const normal = geometry!.getAttribute("normal");
    const color = geometry!.getAttribute("color");
    expect(position.count).toBe(sink.quads.length * 6);
    expect(position.count / 3).toBe(sink.quads.length * 2);
    expect(normal.count).toBe(position.count);
    expect(color.count).toBe(position.count);
    for (let vertex = 0; vertex < position.count; vertex += 1) {
      expect(Number.isFinite(position.getX(vertex) + position.getY(vertex) + position.getZ(vertex))).toBe(true);
      expect(normal.getY(vertex)).toBe(0);
      expect(Math.hypot(normal.getX(vertex), normal.getZ(vertex))).toBeCloseTo(1, 6);
      expect(color.getX(vertex)).toBeGreaterThanOrEqual(0);
    }
    // 六枚顶点都把各自 quad 的高写进去：min/max 的差就是窗高。
    const quad = sink.quads[0];
    let low = Number.POSITIVE_INFINITY;
    let high = Number.NEGATIVE_INFINITY;
    for (let vertex = 0; vertex < 6; vertex += 1) {
      low = Math.min(low, position.getY(vertex));
      high = Math.max(high, position.getY(vertex));
    }
    expect(high - low).toBeCloseTo(quad.height, 6);
    geometry!.dispose();
  });

  it("builds nothing when no window is lit", () => {
    expect(buildWindowGlowGeometry([])).toBeNull();
  });
});
