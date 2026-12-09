import { describe, expect, it } from "vitest";
import {
  eaveLineLevels,
  facadeColumnOpeningConflicts,
  planDoorFrameClearance,
  planFacadeColumns,
  planFacadeWindowCenters,
  planFacadeWindowsBetweenColumns,
  planGablePosts,
  planStoreys,
  wallSegmentsAroundOpenings,
} from "../../src/render/traditional-buildings/facade-structure";

describe("historical facade structure plan", () => {
  it("keeps posts out of storefront and door openings while supporting both jambs", () => {
    for (const [width, bays, opening] of [
      [7, 3, 4.9],
      [12, 4, 8.4],
      [28, 9, 1.1],
    ]) {
      const columns = planFacadeColumns(width, bays, opening);
      const half = opening / 2;
      expect(facadeColumnOpeningConflicts(columns, 0.3, [{ start: -half, end: half, bottom: 0.3, top: 2.8 }])).toEqual([]);
      expect(columns).toContainEqual(expect.closeTo(-half - 0.22, 3));
      expect(columns).toContainEqual(expect.closeTo(half + 0.22, 3));
    }
  });

  it("segments a side wall around windows without covering their clear area", () => {
    const length = 9;
    const openings = [-2.7, 2.7].map((center) => ({
      start: center - 0.62,
      end: center + 0.62,
      bottom: 1.1,
      top: 2.1,
    }));
    const segments = wallSegmentsAroundOpenings(length, 0.32, 4.2, openings);

    for (const opening of openings) {
      for (const segment of segments) {
        const horizontalOverlap = segment.center - segment.length / 2 < opening.end && segment.center + segment.length / 2 > opening.start;
        const verticalOverlap = segment.bottom < opening.top && segment.bottom + segment.height > opening.bottom;
        expect(horizontalOverlap && verticalOverlap).toBe(false);
      }
    }
    const actualWallArea = segments.reduce((sum, segment) => sum + segment.length * segment.height, 0);
    const expectedWallArea = length * (4.2 - 0.32) - openings.reduce(
      (sum, opening) => sum + (opening.end - opening.start) * (opening.top - opening.bottom),
      0,
    );
    expect(actualWallArea).toBeCloseTo(expectedWallArea, 5);
  });

  it("keeps upper-floor window openings clear of doorway jamb columns", () => {
    for (const [width, bays, door] of [
      [7, 3, 1.1],
      [12, 4, 8.4],
    ]) {
      const columns = planFacadeColumns(width, bays, door);
      const windowWidth = (width / bays) * 0.62;
      const centers = planFacadeWindowCenters(width, bays, columns, windowWidth);
      for (const center of centers) {
        expect(columns.every((column) => Math.abs(center - column) >= windowWidth / 2 + 0.15 - 0.001)).toBe(true);
      }
      expect(centers.length).toBeGreaterThan(0);
    }
  });
});

describe("facade clearance planning", () => {
  it("keeps a door frame and its support post from overlapping", () => {
    for (const [door, frame, support] of [
      [1.1, 0.14, 0.3],
      [2.4, 0.14, 0.44],
      [3.2, 0.18, 0.44],
    ]) {
      const clearance = planDoorFrameClearance(door, frame, support);
      const frameOuter = clearance.frameX + frame / 2;
      const supportInner = clearance.supportX - support / 2;
      expect(supportInner).toBeGreaterThanOrEqual(frameOuter);
      const columns = planFacadeColumns(9, 3, door, 0.3, support, clearance.jambInset);
      expect(columns).toContainEqual(expect.closeTo(clearance.supportX, 3));
      expect(columns).toContainEqual(expect.closeTo(-clearance.supportX, 3));
      expect(
        facadeColumnOpeningConflicts(columns, 0.3, [
          { start: -door / 2, end: door / 2, bottom: 0.32, top: 2.42 },
        ]),
      ).toEqual([]);
    }
  });

  it("spaces side-wall posts on the bay rhythm and closes both corners", () => {
    for (const [depth, spacing] of [
      [8, 3],
      [11, 2.6],
      [4.5, 3.4],
    ]) {
      const posts = planGablePosts(depth, spacing);
      expect(posts[0]).toBeCloseTo(-depth / 2, 3);
      expect(posts[posts.length - 1]).toBeCloseTo(depth / 2, 3);
      const step = depth / (posts.length - 1);
      for (let index = 1; index < posts.length; index += 1) {
        // Posts are rounded to millimetres like the facade grid, so the bay
        // step matches within a rounding error rather than exactly.
        expect(posts[index] - posts[index - 1]).toBeCloseTo(step, 2);
      }
    }
  });

  it("resolves one eave line instead of five stacked heights", () => {
    for (const [bodyTop, thickness] of [
      [6.4, 0.24],
      [3.6, 0.24],
      [12.5, 0.24],
    ]) {
      const levels = eaveLineLevels(bodyTop, thickness);
      expect(levels.slabTop).toBeCloseTo(bodyTop, 6);
      expect(levels.slabBottom).toBeCloseTo(bodyTop - thickness, 6);
      expect(levels.stripHeight).toBeCloseTo(thickness, 6);
      expect(levels.stripCentre).toBeCloseTo((levels.slabTop + levels.slabBottom) / 2, 6);
      expect(levels.slabBottom).toBeGreaterThan(levels.stripCentre - thickness);
    }
  });
});

describe("storey windows", () => {
  it("keeps every window clear of the posts that carry the storey above", () => {
    for (const [width, bays, opening] of [
      [11.2, 4, 7.84],
      [10.9, 4, 7.63],
      [9.6, 3, 6.72],
    ]) {
      const columns = planFacadeColumns(width, bays, opening, 0.3, 0.44, 0.16);
      const windows = planFacadeWindowsBetweenColumns(columns, (width / bays) * 0.62);
      expect(windows.length).toBeGreaterThan(0);
      for (const window of windows) {
        expect(window.center - window.width / 2).toBeGreaterThan(-width / 2);
        expect(window.center + window.width / 2).toBeLessThan(width / 2);
        for (const column of columns) {
          const clear = Math.abs(window.center - column);
          expect(clear).toBeGreaterThanOrEqual(0.15 + 0.06 + window.width / 2 - 0.001);
        }
      }
    }
  });

  it("splits a wide span into several windows instead of one blank panel", () => {
    const columns = [-4, -1, 1, 4];
    const windows = planFacadeWindowsBetweenColumns(columns, 1.4);
    const middle = windows.filter((window) => Math.abs(window.center) < 3);
    expect(middle.length).toBeGreaterThanOrEqual(2);
    for (const window of middle) {
      expect(window.width).toBeLessThanOrEqual(1.4 + 0.001);
      expect(window.width).toBeGreaterThanOrEqual(0.5);
    }
  });
});

describe("storey levels", () => {
  it("keeps a single-storey house on one band", () => {
    const levels = planStoreys(0.32, 6.02, 1, 3);
    expect(levels).toHaveLength(2);
    expect(levels[0]).toBeCloseTo(0.32, 3);
    expect(levels[1]).toBeCloseTo(6.02, 3);
  });

  it("shares the eave shortfall across every storey instead of the top one", () => {
    const levels = planStoreys(0.32, 11.72, 4, 3);
    expect(levels).toHaveLength(5);
    expect(levels[4]).toBeCloseTo(11.72, 3);
    const lift = (11.72 - 0.32) / 4;
    expect(levels[1] - levels[0]).toBeCloseTo(lift, 2);
    expect(lift).toBeLessThan(3);
  });

  it("stays strictly ascending for every storey count in use", () => {
    for (const floors of [1, 2, 3, 4]) {
      const levels = planStoreys(0.32, floors * 3 - 0.28, floors, 3);
      for (let index = 1; index < levels.length; index += 1) {
        expect(levels[index]).toBeGreaterThan(levels[index - 1]);
      }
    }
  });
});
