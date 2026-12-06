import { describe, expect, it } from "vitest";
import {
  clockLabel,
  countdownLabel,
  countRows,
  eventProgress,
  eventWindowLabel,
  historyRows,
  shichenWindowLabel,
} from "../../src/ui/events/event-panel-model";
import type { CityEventStatus } from "../../src/simulation/events/event-types";

describe("event panel model", () => {
  it("labels a window that crosses midnight with both days", () => {
    expect(clockLabel(0)).toBe("第 1 天 00:00");
    expect(clockLabel(17 * 60 + 5)).toBe("第 1 天 17:05");
    expect(eventWindowLabel(17 * 60, 24 * 60 + 60)).toBe("第 1 天 17:00 → 第 2 天 01:00");
  });

  it("puts the watch window on the card face", () => {
    expect(shichenWindowLabel(17 * 60, 18 * 60 + 30)).toBe("酉时 · 日入 → 酉时 · 日入");
    expect(shichenWindowLabel(17 * 60, 24 * 60 + 60)).toBe("酉时 · 日入 → 丑时 · 鸡鸣（次日）");
  });

  it("counts down in whole days, hours and minutes", () => {
    expect(countdownLabel(0)).toBe("现在");
    expect(countdownLabel(45)).toBe("45 分钟");
    expect(countdownLabel(90)).toBe("1 小时 30 分");
    expect(countdownLabel(2 * 1440 + 180)).toBe("2 天 3 小时");
    expect(countdownLabel(-30)).toBe("现在");
  });

  it("clamps progress to the window", () => {
    const view = { start: 600, end: 720 };
    expect(eventProgress(view, 540)).toBe(0);
    expect(eventProgress(view, 660)).toBe(0.5);
    expect(eventProgress(view, 900)).toBe(1);
    expect(eventProgress({ start: 600, end: 600 }, 600)).toBe(0);
  });

  it("folds preparing and peak into the four headline numbers", () => {
    const counts = Object.fromEntries(
      ["scheduled", "preparing", "announced", "active", "peak", "winding-down", "completed", "archived", "paused", "postponed", "cancelled", "interrupted", "failed"].map((key) => [key, 0]),
    ) as Record<CityEventStatus, number>;
    counts.scheduled = 2;
    counts.postponed = 1;
    counts.preparing = 1;
    counts.announced = 1;
    counts.active = 1;
    counts.peak = 2;
    counts.completed = 3;
    const rows = countRows(counts);
    expect(rows.map((row) => row.value)).toEqual([3, 2, 3, 3]);
    expect(rows.map((row) => row.label)).toEqual(["已排期", "筹备中", "进行中", "已结束"]);
  });

  it("shows the newest history entries first", () => {
    const rows = historyRows([
      { eventId: "a", definitionId: "d", name: "甲", category: "public", venueId: "v", status: "completed", scheduledStart: 0, scheduledEnd: 60, participants: 3, concludedAt: 60 },
      { eventId: "b", definitionId: "d", name: "乙", category: "public", venueId: "v", status: "cancelled", scheduledStart: 0, scheduledEnd: 60, participants: 0, concludedAt: 120 },
    ]);
    expect(rows.map((row) => row.name)).toEqual(["乙", "甲"]);
    expect(rows[0].statusLabel).toBe("取消");
    expect(rows[1].window).toBe("子时 · 夜半 → 丑时 · 鸡鸣");
    expect(rows[1].windowTitle).toBe("第 1 天 00:00 → 第 1 天 01:00");
  });
});
