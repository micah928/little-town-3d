import { describe, expect, it } from "vitest";
import {
  DEFAULT_PEDESTRIAN_LOD_BANDS,
  PEDESTRIAN_HIDDEN_LOD,
  countLods,
  lodForDistance,
} from "../../src/render/people/pedestrian-lod";

describe("pedestrian LOD bands", () => {
  it("hands out four levels and hides residents past the last band", () => {
    const at = (distance: number) => lodForDistance(distance);
    expect(at(0)).toBe(0);
    expect(at(45)).toBe(0);
    expect(at(45.01)).toBe(1);
    expect(at(110)).toBe(1);
    expect(at(110.01)).toBe(2);
    expect(at(260)).toBe(2);
    expect(at(260.01)).toBe(3);
    expect(at(420)).toBe(3);
    expect(at(420.01)).toBe(PEDESTRIAN_HIDDEN_LOD);
  });

  it("never draws an unknown or negative distance", () => {
    expect(lodForDistance(Number.NaN)).toBe(PEDESTRIAN_HIDDEN_LOD);
    expect(lodForDistance(Number.POSITIVE_INFINITY)).toBe(PEDESTRIAN_HIDDEN_LOD);
    expect(lodForDistance(-1)).toBe(PEDESTRIAN_HIDDEN_LOD);
  });

  it("keeps the bands ordered so a level never appears closer than a finer one", () => {
    const { near, mid, far, max } = DEFAULT_PEDESTRIAN_LOD_BANDS;
    expect(near).toBeLessThan(mid);
    expect(mid).toBeLessThan(far);
    expect(far).toBeLessThan(max);
    // 420 m still draws an impostor, so the old 340 m hard cut moved outwards.
    expect(max).toBeGreaterThanOrEqual(420);
  });

  it("counts the live levels, including the 255 sentinel for hidden", () => {
    const levels = new Uint8Array([0, 0, 1, 2, 3, 255, 7]);
    expect(countLods(levels)).toEqual({ l0: 2, l1: 1, l2: 1, l3: 1, hidden: 2, total: 7 });
    expect(countLods(levels, 3)).toEqual({ l0: 2, l1: 1, l2: 0, l3: 0, hidden: 0, total: 3 });
  });
});
