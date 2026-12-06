import { describe, expect, it } from "vitest";
import { placeAnchor } from "../../src/ui/shell/InspectorHost";
import type { CardLimits } from "../../src/ui/shell/InspectorHost";

const LIMITS: CardLimits = {
  minX: 160,
  maxX: 1226,
  minY: 230,
  maxY: 640,
  dockX: 1226,
  dockY: 230,
};

describe("placeAnchor", () => {
  it("docks in the top-right corner when the projection failed", () => {
    expect(placeAnchor(null, LIMITS)).toEqual({ anchor: { x: 1226, y: 230 }, docked: true });
  });

  it("leaves an anchor inside the stage untouched", () => {
    expect(placeAnchor({ x: 500, y: 400 }, LIMITS)).toEqual({ anchor: { x: 500, y: 400 }, docked: false });
  });

  it("pulls an anchor out from under the nav rail and the top status bar", () => {
    expect(placeAnchor({ x: 8, y: 12 }, LIMITS)).toEqual({ anchor: { x: 160, y: 230 }, docked: false });
  });

  it("keeps an off-stage anchor clear of the right edge and the timeline", () => {
    expect(placeAnchor({ x: 4000, y: 5000 }, LIMITS)).toEqual({ anchor: { x: 1226, y: 640 }, docked: false });
  });
});
