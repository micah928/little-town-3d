import { describe, expect, it } from "vitest";
import { FESTIVALS } from "../../../src/simulation/calendar/festival-catalog";
import { BASE_EVENT_DEFINITIONS } from "../../../src/simulation/events/event-catalog";
import {
  DRAGON_BOAT_PREP_DEFINITION,
  FESTIVAL_EVENT_DEFINITIONS,
  createFestivalRegistry,
  festivalEventDefinition,
  festivalEventId,
  isFestivalEventId,
  isWaterRaceDefinition,
} from "../../../src/simulation/events/festival-events";

describe("年度节庆的事件定义", () => {
  it("一年十三条节庆各有一条可排期定义", () => {
    expect(FESTIVAL_EVENT_DEFINITIONS).toHaveLength(FESTIVALS.length);
    expect(FESTIVALS.length).toBe(13);
    for (const definition of FESTIVAL_EVENT_DEFINITIONS) {
      expect(definition.durationMinutes).toBeGreaterThan(0);
      expect(definition.venue.capacity).toBeGreaterThan(0);
      expect(isFestivalEventId(definition.id)).toBe(true);
      expect(definition.tags).toContain("festival");
    }
  });

  it("定义从日历取时长与准备期，不另写一份日期", () => {
    for (const festival of FESTIVALS) {
      const definition = festivalEventDefinition(festival);
      expect(definition.id).toBe(festivalEventId(festival.id));
      expect(definition.name).toBe(festival.name);
      expect(definition.durationMinutes).toBe(festival.durationMinutes);
      expect(definition.preparationMinutes).toBe(festival.preparationMinutes);
      expect(definition.venue.venueIds).toEqual([]);
    }
  });

  it("元宵是夜间灯市，端午是水上赛事", () => {
    const lantern = FESTIVAL_EVENT_DEFINITIONS.find((entry) => entry.id === "festival:lantern-festival");
    const dragon = FESTIVAL_EVENT_DEFINITIONS.find((entry) => entry.id === "festival:dragon-boat");
    expect(lantern?.venue.kind).toBe("market");
    expect(lantern?.tags).toContain("lantern");
    expect(lantern?.tags).toContain("night");
    expect(lantern?.weatherPolicy).toBe("postpone");
    expect(dragon?.venue.kind).toBe("waterway");
    expect(isWaterRaceDefinition(dragon!)).toBe(true);
    expect(isWaterRaceDefinition(lantern!)).toBe(false);
  });

  it("寺庙节庆雨天只开室内，年节不受天气影响", () => {
    const buddha = FESTIVAL_EVENT_DEFINITIONS.find((entry) => entry.id === "festival:buddha-birthday");
    const newYear = FESTIVAL_EVENT_DEFINITIONS.find((entry) => entry.id === "festival:new-year");
    expect(buddha?.weatherPolicy).toBe("indoor-only");
    expect(buddha?.venue.kind).toBe("temple");
    expect(newYear?.weatherPolicy).toBe("ignore");
  });

  it("中元的夜巡走街巷，不被只有十六席的寺殿挡下", () => {
    const ghost = FESTIVAL_EVENT_DEFINITIONS.find((entry) => entry.id === "festival:ghost-festival");
    expect(ghost?.venue.kind).toBe("street");
    expect(ghost?.venue.capacity).toBe(220);
    expect(ghost?.tags).toContain("religious");
    expect(ghost?.weatherPolicy).toBe("indoor-only");
  });

  it("端午另有赛前包粽窗口，只订一次且不参与龙舟竞速", () => {
    expect(DRAGON_BOAT_PREP_DEFINITION.durationMinutes).toBe(60);
    expect(DRAGON_BOAT_PREP_DEFINITION.venue.kind).toBe("waterway");
    expect(DRAGON_BOAT_PREP_DEFINITION.tags).toContain("preparation");
    expect(DRAGON_BOAT_PREP_DEFINITION.tags).not.toContain("water-race");
  });

  it("注册表同时装日常活动与全年节庆，且 id 不重复", () => {
    const registry = createFestivalRegistry();
    expect(registry.size).toBe(BASE_EVENT_DEFINITIONS.length + FESTIVAL_EVENT_DEFINITIONS.length + 1);
    const ids = registry.list().map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(registry.get("festival:mid-autumn")?.category).toBe("festival");
  });
});
