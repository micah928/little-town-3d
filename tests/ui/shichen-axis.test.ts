import { describe, expect, it, vi } from "vitest";
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  AXIS_ANCHOR_MINUTE,
  ShichenAxis,
  axisFractionOf,
  axisOffsetOf,
  minuteForFraction,
  minuteForOffset,
  percentOf,
  segmentIndexForMinute,
  segmentStartMinute,
  type ShichenAxisProps,
} from "../../src/ui/almanac/ShichenAxis";
import { MINUTES_PER_DAY } from "../../src/simulation/clock/clock-types";
import {
  MINUTES_PER_QUARTER,
  MINUTES_PER_SHICHEN,
  SHICHEN,
  shichenForMinute,
} from "../../src/ui/time/shichen";

// 17:35 of the board fixture: 酉时, sunrise 05:42, sunset 18:47.
const PRIMARY: ShichenAxisProps = { minuteOfDay: 1055, sunriseMinute: 342, sunsetMinute: 1127 };

// One client unit is one day minute, so a stubbed pointer hands the handler exactly
// the minute it is meant to sit on.
const RAIL_PERCENTS = ["0.000", "8.333", "16.667", "25.000", "33.333", "41.667", "50.000", "58.333", "66.667", "75.000", "83.333", "91.667"];

interface RailStub {
  dataset: Record<string, string>;
  getBoundingClientRect: () => { left: number; width: number };
  setPointerCapture: (pointerId: number) => void;
  hasPointerCapture: (pointerId: number) => boolean;
  releasePointerCapture: (pointerId: number) => void;
}

interface AxisHandlers {
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
}

function rail(): RailStub {
  return {
    dataset: {},
    getBoundingClientRect: () => ({ left: 0, width: MINUTES_PER_DAY }),
    setPointerCapture: () => undefined,
    hasPointerCapture: (pointerId: number) => pointerId > 0,
    releasePointerCapture: () => undefined,
  };
}

function pointer(node: RailStub, clientX: number): ReactPointerEvent<HTMLDivElement> {
  const event = { currentTarget: node, clientX, pointerId: 1, preventDefault: () => undefined };
  return event as unknown as ReactPointerEvent<HTMLDivElement>;
}

function pressedKey(name: string): ReactKeyboardEvent<HTMLDivElement> {
  const event = { key: name, preventDefault: () => undefined };
  return event as unknown as ReactKeyboardEvent<HTMLDivElement>;
}

function handlers(props: ShichenAxisProps): AxisHandlers {
  return (ShichenAxis(props) as ReactElement<AxisHandlers>).props;
}

function markup(props: ShichenAxisProps): string {
  return renderToStaticMarkup(ShichenAxis(props));
}

function stylesFor(source: string, token: string): string[] {
  const pattern = new RegExp(`class="[^"]*${token}[^"]*" style="([^"]+)"`, "g");
  return [...source.matchAll(pattern)].map((match) => match[1]);
}

describe("segment boundaries are read off shichen.ts, never assumed", () => {
  it("anchors the track where the 子时 entry opens", () => {
    expect(AXIS_ANCHOR_MINUTE).toBe(SHICHEN[0].startMinute);
    expect(minuteForFraction(0)).toBe(SHICHEN[0].startMinute);
  });

  it("keeps the twelve entries in table order", () => {
    expect(SHICHEN).toHaveLength(12);
    expect(SHICHEN.map((entry) => entry.branch).join("")).toBe("子丑寅卯辰巳午未申酉戌亥");
  });

  it("starts segment k at the table start of entry k", () => {
    for (let index = 0; index < SHICHEN.length; index += 1) {
      const start = segmentStartMinute(index);
      expect(start).toBe(SHICHEN[index].startMinute);
      expect(shichenForMinute(start).index).toBe(index);
      expect(segmentIndexForMinute(start)).toBe(index);
    }
  });

  it("answers the same watch as shichenForMinute for every minute of the day", () => {
    for (let minute = 0; minute < MINUTES_PER_DAY; minute += 1) {
      const expected = shichenForMinute(minute);
      expect(segmentIndexForMinute(minute)).toBe(expected.index);
      expect(segmentStartMinute(expected.index)).toBe(expected.definition.startMinute);
    }
  });

  it("reads 酉时 from 17:00, 卯时 from 05:00 and 子时 from 23:00", () => {
    expect(segmentStartMinute(9)).toBe(17 * 60);
    expect(segmentStartMinute(3)).toBe(5 * 60);
    expect(segmentStartMinute(2)).toBe(3 * 60);
    expect(segmentStartMinute(0)).toBe(23 * 60);
  });
});

describe("minute and pointer geometry", () => {
  it("rotates the clock onto the watch order and back without losing a minute", () => {
    for (let minute = 0; minute < MINUTES_PER_DAY; minute += 7) {
      expect(axisOffsetOf(minute)).toBe((minute - SHICHEN[0].startMinute + MINUTES_PER_DAY) % MINUTES_PER_DAY);
      expect(axisFractionOf(minute)).toBe(axisOffsetOf(minute) / MINUTES_PER_DAY);
      expect(minuteForFraction(axisFractionOf(minute))).toBe(minute);
    }
  });

  it("places a mark at the clock share of the day", () => {
    expect(percentOf(0.75)).toBe("75.000%");
    expect(percentOf(axisFractionOf(17 * 60))).toBe("75.000%");
    expect(percentOf(axisFractionOf(342))).toBe("27.917%");
    expect(percentOf(MINUTES_PER_SHICHEN / MINUTES_PER_DAY)).toBe("8.333%");
  });

  it("walks offsets back into the day and wraps outside it", () => {
    expect(minuteForOffset(MINUTES_PER_SHICHEN * 3)).toBe(5 * 60);
    expect(minuteForOffset(MINUTES_PER_DAY)).toBe(AXIS_ANCHOR_MINUTE);
    expect(minuteForOffset(-30)).toBe(MINUTES_PER_DAY - 90);
    expect(minuteForOffset(Number.NaN)).toBe(AXIS_ANCHOR_MINUTE);
  });
});

describe("the drawn track", () => {
  it("draws one segment per entry, each a twelfth of the track", () => {
    const source = markup(PRIMARY);
    expect(source.match(/alm-axis__seg(?: is-current)?"/g)).toHaveLength(12);
    expect(stylesFor(source, "alm-axis__seg")).toEqual(RAIL_PERCENTS.map((left) => `left:${left}%;width:8.333%`));
  });

  it("writes the branches in table order", () => {
    const source = markup(PRIMARY);
    const branches = [...source.matchAll(/data-axis-branch="(.)"/g)].map((match) => match[1]);
    expect(branches).toEqual(SHICHEN.map((entry) => entry.branch));
    expect(source.match(/alm-axis__branch" aria-hidden="true"/g)).toHaveLength(12);
  });

  it("marks the running watch from shichenForMinute", () => {
    const source = markup(PRIMARY);
    expect(source.match(/class="alm-axis__seg is-current"/g)).toHaveLength(1);
    expect(source).toContain(`class="alm-axis__seg is-current" style="left:75.000%;width:8.333%"`);
    expect(shichenForMinute(1055).definition.branch).toBe("酉");
  });

  it("marks sunrise, sunset and the running minute where the snapshot puts them", () => {
    const source = markup(PRIMARY);
    expect(stylesFor(source, "alm-axis__sun")).toEqual(["left:27.917%", "left:82.431%"]);
    expect(stylesFor(source, "alm-axis__cursor")).toEqual(["left:77.431%"]);
    expect(source).toContain(`title="日出 卯初三刻"`);
    expect(source).toContain(`title="日落 酉正四刻"`);
  });

  it("carries the whole day as a slider", () => {
    const source = markup(PRIMARY);
    expect(source).toContain(`role="slider"`);
    expect(source).toContain(`aria-valuemin="0"`);
    expect(source).toContain(`aria-valuemax="1439"`);
    expect(source).toContain(`aria-valuenow="1055"`);
    expect(source).toContain(`aria-label="十二时辰进度轴"`);
  });

  it("only offers the keyboard when the shell can seek", () => {
    const readOnly = markup(PRIMARY);
    expect(readOnly).toContain(`aria-readonly="true"`);
    expect(readOnly).toContain(`tabindex="-1"`);
    const editable = markup({ ...PRIMARY, onSeekMinute: () => undefined });
    expect(editable).toContain(`aria-readonly="false"`);
    expect(editable).toContain(`tabindex="0"`);
  });

  it("truncates a fractional minute instead of leaking it", () => {
    expect(markup({ ...PRIMARY, minuteOfDay: 1055.4 })).toContain(`aria-valuenow="1055"`);
    expect(markup({ ...PRIMARY, minuteOfDay: 1055.9 })).toContain(`aria-valuenow="1055"`);
  });
});

describe("steering the clock", () => {
  it("asks for one quarter hour per arrow and wraps at midnight", () => {
    const seek = vi.fn();
    const axis = handlers({ ...PRIMARY, onSeekMinute: seek });
    axis.onKeyDown(pressedKey("ArrowRight"));
    expect(seek).toHaveBeenLastCalledWith(1055 + MINUTES_PER_QUARTER);
    axis.onKeyDown(pressedKey("ArrowLeft"));
    expect(seek).toHaveBeenLastCalledWith(1055 - MINUTES_PER_QUARTER);
    axis.onKeyDown(pressedKey("ArrowDown"));
    expect(seek).toHaveBeenCalledTimes(2);
    const dawn = handlers({ minuteOfDay: 5, sunriseMinute: 0, sunsetMinute: 0, onSeekMinute: seek });
    dawn.onKeyDown(pressedKey("ArrowLeft"));
    expect(seek).toHaveBeenLastCalledWith(MINUTES_PER_DAY + 5 - MINUTES_PER_QUARTER);
    const dusk = handlers({ minuteOfDay: 1430, sunriseMinute: 0, sunsetMinute: 0, onSeekMinute: seek });
    dusk.onKeyDown(pressedKey("ArrowRight"));
    expect(seek).toHaveBeenLastCalledWith(1430 + MINUTES_PER_QUARTER - MINUTES_PER_DAY);
  });

  it("jumps to the start of the watch that was clicked", () => {
    const seek = vi.fn();
    const node = rail();
    const axis = handlers({ ...PRIMARY, onSeekMinute: seek });
    // track offset 30 is 00:10 in watch order, inside 子时 (23:00 - 01:00)
    expect(minuteForOffset(30)).toBe(1410);
    axis.onPointerDown(pointer(node, 30));
    axis.onPointerUp(pointer(node, 31));
    expect(seek).toHaveBeenLastCalledWith(SHICHEN[0].startMinute);
    // track offset 690 is 10:30, inside 巳时 (09:00 - 11:00)
    expect(minuteForOffset(690)).toBe(630);
    expect(shichenForMinute(630).definition.branch).toBe("巳");
    axis.onPointerDown(pointer(node, 690));
    axis.onPointerUp(pointer(node, 691));
    expect(seek).toHaveBeenLastCalledWith(SHICHEN[5].startMinute);
    expect(seek).toHaveBeenCalledTimes(2);
  });

  it("scrubs minute by minute once the pointer travels past the click slop", () => {
    const seek = vi.fn();
    const node = rail();
    const axis = handlers({ ...PRIMARY, onSeekMinute: seek });
    axis.onPointerDown(pointer(node, 500));
    axis.onPointerMove(pointer(node, 501));
    expect(seek).not.toHaveBeenCalled();
    // the pointer reads a track offset, the callback a minute of day: 10:30 then 18:47
    axis.onPointerMove(pointer(node, 690));
    expect(seek).toHaveBeenLastCalledWith(630);
    axis.onPointerMove(pointer(node, 1187));
    expect(seek).toHaveBeenLastCalledWith(1127);
    axis.onPointerUp(pointer(node, 1187));
    expect(seek).toHaveBeenCalledTimes(2);
  });

  it("ignores a pointer that never touched the track", () => {
    const seek = vi.fn();
    handlers({ ...PRIMARY, onSeekMinute: seek }).onPointerMove(pointer(rail(), 900));
    expect(seek).not.toHaveBeenCalled();
  });

  it("stays inert when the shell cannot seek", () => {
    const silent = handlers(PRIMARY);
    const node = rail();
    expect(() => {
      silent.onPointerDown(pointer(node, 10));
      silent.onPointerMove(pointer(node, 900));
      silent.onPointerUp(pointer(node, 900));
      silent.onKeyDown(pressedKey("ArrowRight"));
    }).not.toThrow();
    expect(node.dataset.axisDragging).toBeUndefined();
  });
});
