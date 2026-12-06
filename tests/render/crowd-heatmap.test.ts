import { describe, expect, it } from "vitest";
import { binCrowd, heatIntensity } from "../../src/render/people/crowd-heatmap";
import type { PedestrianTransform } from "../../src/simulation/pedestrians/pedestrian-types";

function walker(id: string, x: number, z: number): PedestrianTransform {
  return {
    residentId: id,
    position: { x, y: 0, z },
    rotation: 0,
    velocity: 1,
    walking: true,
    animationPhase: 0,
    movementState: "walking",
    characterPreset: "resident",
  };
}

describe("人群热力图分箱", () => {
  it("同一格的人合并，格心落在格子中央", () => {
    const cells = binCrowd([walker("a", 1, 1), walker("b", 2, 3), walker("c", 25, 1)], 10);
    expect(cells).toHaveLength(2);
    expect(cells[0]).toEqual({ x: 5, z: 5, count: 2 });
    expect(cells[1]).toEqual({ x: 25, z: 5, count: 1 });
  });

  it("最挤的格排在最前，顺序稳定", () => {
    const transforms = [walker("a", 0, 0), walker("b", 1, 1), walker("c", 1, 2), walker("d", 30, 30)];
    const first = binCrowd(transforms, 10);
    const second = binCrowd([...transforms].reverse(), 10);
    expect(first).toEqual(second);
    expect(first[0].count).toBe(3);
  });

  it("minCount 过滤稀疏格，非法格宽返回空", () => {
    const cells = binCrowd([walker("a", 0, 0), walker("b", 100, 100)], 10, 2);
    expect(cells).toHaveLength(0);
    expect(binCrowd([walker("a", 0, 0)], 0)).toHaveLength(0);
  });

  it("强度随人数单调上升且封顶在 1", () => {
    expect(heatIntensity(0, 10)).toBe(0);
    expect(heatIntensity(1, 10)).toBeLessThan(heatIntensity(5, 10));
    expect(heatIntensity(10, 10)).toBe(1);
    expect(heatIntensity(1, 1)).toBeGreaterThan(0);
  });
});
