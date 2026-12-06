/**
 * 门前石阶从渲染器内联几何抽成 world 层纯函数（阶段 11 C）。
 * 数值必须与 Stage 10 的内联写法逐位相同：渲染器与空间审计共用这一份计划，
 * 任何一侧改动都会让「审计看不见的构件」重新出现。
 */
import { describe, expect, it } from "vitest";
import {
  planEntranceSteps,
  solidDoorWidth,
  storefrontOpeningWidth,
} from "../../src/world/historical-buildings/entrance-steps";

describe("entrance step planning", () => {
  it("lays two stone steps in front of an open shopfront", () => {
    const steps = planEntranceSteps({ width: 10, depth: 8, open: true });
    expect(steps).toHaveLength(2);
    expect(steps[0].x).toBe(0);
    expect(steps[0].z).toBeCloseTo(4 + 0.32, 6);
    expect(steps[0].width).toBeCloseTo(7 * 0.86, 6);
    expect(steps[0].height).toBe(0.18);
    expect(steps[0].depth).toBe(0.48);
    expect(steps[1].z).toBeCloseTo(4 + 0.66, 6);
    expect(steps[1].width).toBeCloseTo(7 * 0.94, 6);
    expect(steps[1].height).toBe(0.12);
    expect(steps[1].depth).toBe(0.42);
  });

  it("lays a single step at a solid door", () => {
    const steps = planEntranceSteps({ width: 10, depth: 8, open: false });
    expect(steps).toHaveLength(1);
    expect(steps[0].z).toBeCloseTo(4 + 0.28, 6);
    expect(steps[0].width).toBeCloseTo(Math.min(1.1, 10 * 0.32) + 0.34, 6);
    expect(steps[0].height).toBe(0.1);
    expect(steps[0].depth).toBe(0.44);
  });

  it("keeps the door panel and the opening inside the frontage", () => {
    expect(storefrontOpeningWidth(10)).toBeCloseTo(7, 6);
    expect(solidDoorWidth(3)).toBeCloseTo(0.96, 6);
    expect(solidDoorWidth(8)).toBe(1.1);
    for (const width of [3, 4.5, 6, 8, 10, 14]) {
      expect(storefrontOpeningWidth(width)).toBeLessThan(width);
      expect(solidDoorWidth(width)).toBeLessThan(width / 2);
    }
  });

  it("is deterministic and free of NaN", () => {
    const once = planEntranceSteps({ width: 9.6, depth: 7.9, open: true });
    const twice = planEntranceSteps({ width: 9.6, depth: 7.9, open: true });
    expect(once).toEqual(twice);
    for (const step of once) {
      for (const value of Object.values(step)) expect(Number.isFinite(value)).toBe(true);
    }
  });
});
