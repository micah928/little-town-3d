import { describe, expect, it } from "vitest";
import {
  PLAQUE_CELL_ASPECT,
  PLAQUE_CELL_COUNT,
  createPlaqueAtlas,
  plaqueUv,
} from "../../src/render/shopfronts/plaque-atlas";

describe("匾额图集", () => {
  it("每格都落在纹理内，且互不重叠", () => {
    const rects = Array.from({ length: PLAQUE_CELL_COUNT }, (_, index) => plaqueUv(index));
    for (const rect of rects) {
      expect(rect.u0).toBeGreaterThan(0);
      expect(rect.u1).toBeLessThan(1);
      expect(rect.v0).toBeGreaterThan(0);
      expect(rect.v1).toBeLessThan(1);
      expect(rect.u1).toBeGreaterThan(rect.u0);
      expect(rect.v1).toBeGreaterThan(rect.v0);
    }
    for (let a = 0; a < rects.length; a++) {
      for (let b = a + 1; b < rects.length; b++) {
        const overlapU = Math.min(rects[a].u1, rects[b].u1) - Math.max(rects[a].u0, rects[b].u0);
        const overlapV = Math.min(rects[a].v1, rects[b].v1) - Math.max(rects[a].v0, rects[b].v0);
        expect(Math.min(overlapU, overlapV)).toBeLessThanOrEqual(0);
      }
    }
  });

  it("格子是横向长条，匾上的字才不会被拉长", () => {
    expect(PLAQUE_CELL_ASPECT).toBe(4);
    expect(PLAQUE_CELL_COUNT).toBe(16);
  });

  it("越界索引仍然给出合法切片，不抛错", () => {
    const rect = plaqueUv(PLAQUE_CELL_COUNT + 3);
    expect(rect.u1).toBeGreaterThan(rect.u0);
    expect(rect.v1).toBeGreaterThan(rect.v0);
  });

  it("没有 DOM 时不造图集，招牌退回纯木色板面", () => {
    expect(createPlaqueAtlas(["孙家酒楼", "同春茶坊"])).toBeNull();
    expect(createPlaqueAtlas([])).toBeNull();
  });
});