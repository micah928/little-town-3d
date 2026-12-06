import { describe, expect, it } from "vitest";
import { FestivalPresentationController, type FestivalPresentationState } from "../../src/simulation/events/festival-presentation";
import { festivalNowRows, moonPhaseLabel, moonViewingWindow, riverPolicyLabel } from "../../src/ui/events/calendar-panel-model";

const controller = new FestivalPresentationController();

function state(id: string, overrides: Partial<FestivalPresentationState> = {}): FestivalPresentationState {
  const profile = controller.profileFor(id);
  return {
    festivalId: id,
    name: profile.name,
    phase: "active",
    windowIndex: 0,
    windowCount: 1,
    night: 1,
    startMinute: 0,
    endMinute: 1440,
    profile,
    ...overrides,
  };
}

describe("calendar panel model", () => {
  it("names the moon by its phase instead of exposing a raw number", () => {
    expect(moonPhaseLabel({ phase: 0.01, illumination: 0 })).toBe("朔月");
    expect(moonPhaseLabel({ phase: 0.25, illumination: 0.5 })).toBe("上弦月");
    expect(moonPhaseLabel({ phase: 0.5, illumination: 0.997 })).toBe("望月");
    expect(moonPhaseLabel({ phase: 0.75, illumination: 0.5 })).toBe("下弦月");
    expect(moonPhaseLabel({ phase: 0.95, illumination: 0.04 })).toBe("残月");
  });

  it("only promises a moon-viewing window when the moon stays up long enough", () => {
    const full = moonViewingWindow(18, 0.5);
    expect(full).not.toBeNull();
    expect(full).toMatch(/^\d{2}:\d{2}–(次日 )?\d{2}:\d{2}$/);
    expect(moonViewingWindow(18, 0.0)).toBeNull();
  });

  it("turns the live river policy into one readable line", () => {
    expect(riverPolicyLabel(undefined)).toBe("常行");
    expect(riverPolicyLabel({ level: "normal", serviceFactor: 1, closed: false, reason: "常行" })).toBe("常行");
    expect(riverPolicyLabel({ level: "race-course", serviceFactor: 0.4, closed: true, reason: "端午赛段封航" })).toBe("端午赛段封航 · 停航");
    expect(riverPolicyLabel({ level: "lantern-zone", serviceFactor: 0.25, closed: false, reason: "元宵河灯区减班" })).toBe("元宵河灯区减班 · 25% 班次");
  });

  it("shows the current observance with its stage, activity and live detail", () => {
    const rows = festivalNowRows({
      states: [
        state("qingming", { startMinute: 8 * 60, endMinute: 20 * 60 }),
        state("dragon-boat", { startMinute: 9 * 60, endMinute: 15 * 60 }),
      ],
      nowMinute: 14 * 60,
      river: { level: "race-course", serviceFactor: 0.4, closed: true, reason: "端午赛段封航" },
      dayIndex: 18,
    });
    expect(rows.map((row) => row.id)).toEqual(["dragon-boat", "qingming"]);
    const dragon = rows[0];
    expect(dragon.stage).toBe("收束");
    expect(dragon.activityLabel).toBe("观赛");
    expect(dragon.detail).toBe("竞渡 09:00 开赛 · 端午赛段封航 · 停航");
    expect(rows[1].stage).toBe("进行");
    expect(rows[1].activityLabel).toBe("踏青");
    expect(rows[1].detail).toBe("插柳踏青 · 河运 端午赛段封航 · 停航");
  });

  it("uses the real moon and the next new-year window in the detail line", () => {
    const rows = festivalNowRows({
      states: [
        state("new-years-eve", { startMinute: 20 * 60, endMinute: 24 * 60, phase: "active" }),
        state("mid-autumn", { startMinute: 18 * 60, endMinute: 23 * 60 }),
      ],
      nowMinute: 21 * 60,
      moon: { phase: 0.5, illumination: 0.997 },
      dayIndex: 18,
      next: { id: "new-year", name: "元日", windowStartMinute: 5 * 60 },
    });
    expect(rows.find((row) => row.id === "new-years-eve")?.detail).toBe("守岁围炉 · 元日 05:00 开");
    const moon = rows.find((row) => row.id === "mid-autumn");
    expect(moon?.detail).toContain("月相 望月 100%");
    expect(moon?.detail).toContain("赏月");
  });
});
