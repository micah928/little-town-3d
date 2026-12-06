import { describe, expect, it } from "vitest";
import { DRAGON_BOAT_PREPARE, festivalActivityFor } from "../../../src/simulation/events/festival-activity";

describe("节庆把居民安排成什么行为", () => {
  it("每个节庆各有自己的活动、角色与是否走亲", () => {
    expect(festivalActivityFor("festival:new-years-eve")).toMatchObject({ kind: "family-reunion", activity: "family_time", householdVisits: false });
    expect(festivalActivityFor("festival:new-year")).toMatchObject({ kind: "new-year-visit", activity: "visiting", role: "visitor", householdVisits: true });
    expect(festivalActivityFor("festival:lantern-festival")).toMatchObject({ kind: "lantern-watch", activity: "entertainment", role: "spectator" });
    expect(festivalActivityFor("festival:dragon-boat")).toMatchObject({ kind: "dragon-boat-watch", activity: "entertainment", role: "spectator" });
    expect(festivalActivityFor("festival:mid-autumn")).toMatchObject({ kind: "moon-watch", activity: "family_time", role: "participant" });
    expect(festivalActivityFor("festival:qingming")).toMatchObject({ kind: "spring-outing", activity: "family_time", role: "resident", householdVisits: false });
    expect(festivalActivityFor("festival:qixi")).toMatchObject({ kind: "qixi-wish", activity: "crafting", role: "participant" });
    expect(festivalActivityFor("festival:ghost-festival")).toMatchObject({ kind: "ghost-lantern", activity: "praying", role: "participant" });
    expect(festivalActivityFor("festival:double-ninth")).toMatchObject({ kind: "double-ninth-climb", activity: "entertainment", role: "participant" });
    expect(festivalActivityFor("festival:winter-solstice")).toMatchObject({ kind: "winter-solstice-visit", activity: "visiting", role: "visitor" });
  });

  it("普通事件没有节庆行为", () => {
    expect(festivalActivityFor("market-day")).toBeNull();
    expect(festivalActivityFor("festival:unknown")).toBeNull();
  });

  it("包粽是赛前独立的 crafting 窗口，不混进观赛", () => {
    expect(DRAGON_BOAT_PREPARE).toMatchObject({ kind: "dragon-boat-prepare", activity: "crafting", householdVisits: false });
    expect(DRAGON_BOAT_PREPARE.label).toBe("包粽");
    expect(festivalActivityFor("festival:dragon-boat-prep")).toBe(DRAGON_BOAT_PREPARE);
    expect(festivalActivityFor("festival:dragon-boat")?.kind).toBe("dragon-boat-watch");
  });
});