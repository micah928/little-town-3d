import { describe, expect, it } from "vitest";
import {
  MISSING_RESIDENT_DATA,
  RESIDENT_PANEL_TITLE,
  buildResidentMetrics,
  buildScheduleSegments,
} from "../../src/ui/panels/ResidentDetailPanel";

const BASE_SOURCE = {
  age: 39,
  lifeStage: "adult",
  occupationName: "茶坊博士",
  workplaceName: "清河茶坊",
  destinationLabel: "清河茶坊",
  travelState: "arrived",
  familyCount: 5,
};

describe("buildResidentMetrics", () => {
  it("puts the four task-book numbers in the metric row", () => {
    const metrics = buildResidentMetrics({
      ...BASE_SOURCE,
      onDuty: { present: 3, staff: 5 },
      pathRemaining: 0,
      pathLength: 221,
    });
    expect(metrics).toHaveLength(4);
    expect(metrics.map((metric) => metric.label)).toEqual(["年龄", "在岗", "行程", "同户"]);
    expect(metrics[0].value).toBe("39");
    expect(metrics[0].unit).toBe("岁");
    expect(metrics[0].state).toBe("成年 · 茶坊博士");
    expect(metrics[1].value).toBe("3");
    expect(metrics[1].state).toBe("清河茶坊 · 编制 5 人");
    expect(metrics[2].value).toBe("0");
    expect(metrics[2].state).toBe("全程 221 m · 已走 100%");
    expect(metrics[3].value).toBe("5");
    expect(metrics[3].state).toContain("不含本人");
  });

  it("falls back to the destination instead of inventing a duty count", () => {
    const metrics = buildResidentMetrics({ ...BASE_SOURCE, occupationName: "暂无固定职业" });
    expect(metrics[1].label).toBe("在岗");
    expect(metrics[1].value).toBe("—");
    expect(metrics[1].state).toBe("无工坊登记 · 去向 清河茶坊");
    expect(metrics[2].value).toBe("—");
    expect(metrics[2].state).toBe("已到达");
  });

  it("never invents a route length when the path is unknown", () => {
    const metrics = buildResidentMetrics({ ...BASE_SOURCE, pathRemaining: 40, travelState: "pending-navigation" });
    expect(metrics[2].value).toBe("40");
    expect(metrics[2].state).toBe("路线长度未记录");
  });
});

describe("buildScheduleSegments", () => {
  const clock = (minute: number): string => String(minute);

  it("keeps x and width in minute units so the SVG needs no inline style", () => {
    const segments = buildScheduleSegments(
      [
        { entryId: "a", startMinute: 0, endMinute: 360, activity: "sleeping", activityLabel: "睡眠", active: false },
        { entryId: "b", startMinute: 360, endMinute: 720, activity: "working", activityLabel: "营生", active: true },
      ],
      clock,
    );
    expect(segments.map((segment) => [segment.start, segment.width])).toEqual([
      [0, 360],
      [360, 360],
    ]);
    expect(segments[1].active).toBe(true);
    expect(segments[1].label).toBe("360–720 营生");
  });

  it("drops empty and out-of-range entries and clamps to one day", () => {
    const segments = buildScheduleSegments(
      [
        { entryId: "zero", startMinute: 600, endMinute: 600, activity: "resting", activityLabel: "歇息", active: false },
        { entryId: "over", startMinute: 1300, endMinute: 1600, activity: "sleeping", activityLabel: "睡眠", active: false },
        { entryId: "neg", startMinute: -60, endMinute: 120, activity: "resting", activityLabel: "歇息", active: false },
      ],
      clock,
    );
    expect(segments.map((segment) => segment.entryId)).toEqual(["over", "neg"]);
    expect(segments[0].width).toBe(140);
    expect(segments[1].start).toBe(0);
    expect(segments[1].width).toBe(120);
  });

  it("gives unknown activities a visible fallback fill", () => {
    const segments = buildScheduleSegments(
      [{ entryId: "x", startMinute: 0, endMinute: 60, activity: "未定义", activityLabel: "未知", active: false }],
      clock,
    );
    expect(segments[0].fill).toBe("#6b7a86");
  });
});

describe("panel contract", () => {
  it("names the panel and lists the data the task book asks for but the simulation lacks", () => {
    expect(RESIDENT_PANEL_TITLE).toBe("人物行状");
    expect(MISSING_RESIDENT_DATA.length).toBeGreaterThanOrEqual(3);
    expect(MISSING_RESIDENT_DATA.join(" ")).toContain("同行");
  });
});
