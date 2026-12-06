import { describe, expect, it } from "vitest";
import {
  PANEL_MIN_TEXT_PX,
  PANEL_TYPE_SCALE,
  planPanelFacade,
} from "../../src/ui/BuildingInfoPanel";

const TEXT_KEYS = ["title", "module", "metric", "body", "label", "note"] as const;

describe("PANEL_TYPE_SCALE", () => {
  it("keeps every text size at or above the 14px body floor", () => {
    expect(PANEL_MIN_TEXT_PX).toBe(14);
    for (const key of TEXT_KEYS) {
      expect(PANEL_TYPE_SCALE[key]).toBeGreaterThanOrEqual(PANEL_MIN_TEXT_PX);
    }
  });

  it("stays inside the task-book bands for a 1920x1080 panel", () => {
    expect(PANEL_TYPE_SCALE.title).toBeGreaterThanOrEqual(22);
    expect(PANEL_TYPE_SCALE.title).toBeLessThanOrEqual(26);
    expect(PANEL_TYPE_SCALE.module).toBeGreaterThanOrEqual(18);
    expect(PANEL_TYPE_SCALE.module).toBeLessThanOrEqual(20);
    expect(PANEL_TYPE_SCALE.metric).toBeGreaterThanOrEqual(24);
    expect(PANEL_TYPE_SCALE.metric).toBeLessThanOrEqual(32);
    expect(PANEL_TYPE_SCALE.body).toBeGreaterThanOrEqual(14);
    expect(PANEL_TYPE_SCALE.body).toBeLessThanOrEqual(16);
    expect(PANEL_TYPE_SCALE.label).toBeGreaterThanOrEqual(13);
    expect(PANEL_TYPE_SCALE.label).toBeLessThanOrEqual(14);
  });

  it("uses a body line height between 1.5 and 1.75", () => {
    expect(PANEL_TYPE_SCALE.leading).toBeGreaterThanOrEqual(1.5);
    expect(PANEL_TYPE_SCALE.leading).toBeLessThanOrEqual(1.75);
  });
});

describe("planPanelFacade", () => {
  it("derives a 4-bay restaurant facade from the real column spacing", () => {
    const plan = planPanelFacade(11.166, 2.853, true);
    expect(plan.bayCount).toBe(4);
    expect(plan.bayWidth).toBeCloseTo(2.7915, 3);
    expect(plan.doorWidth).toBeCloseTo(7.8162, 3);
    expect(plan.bayWidth * plan.bayCount).toBeCloseTo(11.166, 6);
  });

  it("keeps every post on the wall and out of the doorway", () => {
    const plan = planPanelFacade(11.166, 2.853, true);
    expect([...plan.columns].sort((a, b) => a - b)).toEqual(plan.columns);
    expect(new Set(plan.columns).size).toBe(plan.columns.length);
    expect(plan.columns.length).toBeGreaterThanOrEqual(4);
    for (const column of plan.columns) {
      expect(Math.abs(column)).toBeLessThanOrEqual(11.166 / 2 + 1e-6);
      expect(Math.abs(column)).toBeGreaterThanOrEqual(plan.doorWidth / 2 - 1e-3);
    }
  });

  it("centres upper windows only in bays that clear the posts", () => {
    const plan = planPanelFacade(11.166, 2.853, true);
    const halfOpening = (plan.bayWidth * 0.62) / 2 + 0.3 / 2;
    expect(plan.windowCenters).toHaveLength(2);
    for (const center of plan.windowCenters) {
      expect(Math.abs(center)).toBeLessThan(11.166 / 2);
      for (const column of plan.columns) {
        expect(Math.abs(center - column)).toBeGreaterThanOrEqual(halfOpening - 1e-3);
      }
    }
  });

  it("narrows to a solid door when the shopfront is closed", () => {
    const plan = planPanelFacade(1, 9, false);
    expect(plan.bayCount).toBe(2);
    expect(plan.bayWidth).toBeCloseTo(0.5, 6);
    expect(plan.doorWidth).toBeCloseTo(0.32, 6);
  });

  it("clamps degenerate sizes instead of producing NaN", () => {
    const plan = planPanelFacade(3, 0.1, true);
    expect(plan.bayCount).toBe(5);
    expect(plan.bayWidth).toBeCloseTo(0.6, 6);
    expect(plan.doorWidth).toBeCloseTo(2.1, 6);
    expect(plan.columns.length).toBeGreaterThan(0);
    for (const value of [...plan.columns, ...plan.windowCenters]) {
      expect(Number.isFinite(value)).toBe(true);
    }
  });

  it("is deterministic for the same building", () => {
    expect(planPanelFacade(23.692, 3.1, true)).toEqual(planPanelFacade(23.692, 3.1, true));
  });
});
