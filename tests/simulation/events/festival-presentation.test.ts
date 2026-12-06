import { describe, expect, it } from "vitest";
import { festivalOccurrences } from "../../../src/simulation/calendar/calendar";
import { FESTIVALS, festivalById } from "../../../src/simulation/calendar/festival-catalog";
import { FestivalPresentationController, festivalMarketGoods } from "../../../src/simulation/events/festival-presentation";

const LANTERN = festivalById("lantern-festival")!;
const [LANTERN_OCCURRENCE] = festivalOccurrences([LANTERN], 1101);

describe("节庆呈现契约", () => {
  it("给四大节庆各自的装饰、角色、市场与河运意图", () => {
    const controller = new FestivalPresentationController();
    const lantern = controller.profileFor("lantern-festival");
    expect(lantern).toMatchObject({
      name: "元宵",
      priority: 50,
      lifecycle: { nights: 5 },
      river: { policy: "lantern-zone", closedWater: false },
    });
    expect(lantern.decorations).toEqual(expect.arrayContaining(["river-lantern", "sky-lantern", "lantern-string"]));
    expect(lantern.roles).toEqual(expect.arrayContaining(["visitor", "vendor", "performer"]));
    expect(lantern.market.goods).toEqual(expect.arrayContaining(["lamp", "festival-lantern"]));

    expect(controller.profileFor("dragon-boat").market.goods).toEqual(
      expect.arrayContaining(["zongzi", "mugwort-bundle"]),
    );
    expect(controller.profileFor("mid-autumn").market.goods).toContain("mooncake");
    expect(controller.profileFor("dragon-boat").river).toMatchObject({ policy: "race-course", closedWater: true });
    expect(controller.profileFor("mid-autumn").lighting.moonPriority).toBe(1);
    expect(controller.profileFor("new-years-eve").decorations).toEqual(
      expect.arrayContaining(["peach-wood", "door-god", "firecracker"]),
    );
    expect(controller.profileFor("unknown-festival")).toMatchObject({ festivalId: "unknown-festival", priority: 0 });
  });

  it("给五个次要节庆各自的装饰、角色与河运意图", () => {
    const controller = new FestivalPresentationController();
    const qingming = controller.profileFor("qingming");
    expect(qingming).toMatchObject({ name: "清明", priority: 20, river: { policy: "normal", nightServiceFactor: 0.8 } });
    expect(qingming.decorations).toContain("willow-branch");
    expect(controller.profileFor("qixi").decorations).toEqual(expect.arrayContaining(["lantern-string", "moon-viewing-table"]));
    expect(controller.profileFor("ghost-festival").river).toMatchObject({ policy: "lantern-zone", nightServiceFactor: 0.3 });
    expect(controller.profileFor("ghost-festival").decorations).toContain("river-lantern");
    expect(controller.profileFor("double-ninth").decorations).toEqual(expect.arrayContaining(["chrysanthemum", "moon-viewing-table"]));
    expect(controller.profileFor("winter-solstice").market.goods).toContain("wine");
  });

  it("让中元和重阳的活动一直演到当晚散场", () => {
    const ghost = festivalById("ghost-festival")!;
    const doubleNinth = festivalById("double-ninth")!;
    const [ghostWindow] = festivalOccurrences([ghost], 1101);
    const [doubleWindow] = festivalOccurrences([doubleNinth], 1101);
    expect(ghostWindow.windows[0].startMinute % 1440).toBe(7 * 60);
    expect(ghostWindow.windows[0].endMinute % 1440).toBe(22 * 60);
    expect(doubleWindow.windows[0].startMinute % 1440).toBe(8 * 60);
    expect(doubleWindow.windows[0].endMinute % 1440).toBe(20 * 60);
  });

  it("把元宵的每一夜作为独立呈现窗口，而不是一个五日长场", () => {
    const controller = new FestivalPresentationController();
    const [first, second] = LANTERN_OCCURRENCE.windows;
    const opening = controller.at(first.startMinute + 60).find((state) => state.festivalId === "lantern-festival");
    expect(opening).toMatchObject({ phase: "active", windowIndex: 0, windowCount: 5, night: 1 });
    expect(opening?.startMinute).toBe(first.startMinute);
    const secondNight = controller.at(second.startMinute + 60).find((state) => state.festivalId === "lantern-festival");
    expect(secondNight).toMatchObject({ phase: "active", windowIndex: 1, night: 2 });
    const between = controller.at(first.endMinute + 60).find((state) => state.festivalId === "lantern-festival");
    expect(between).toMatchObject({ phase: "preparing", windowIndex: 1, night: 2 });
  });

  it("只给节庆事件返回特色商品，普通市集不沾边", () => {
    expect(festivalMarketGoods("festival:dragon-boat")).toEqual(["zongzi", "mugwort-bundle"]);
    expect(festivalMarketGoods("festival:mid-autumn")).toEqual(["mooncake", "festival-lantern"]);
    expect(festivalMarketGoods("market-day")).toEqual([]);
    expect(festivalMarketGoods("festival:unknown")).toEqual([]);
  });

  it("同一分钟内复用查询结果，跨分钟重新展开", () => {
    const controller = new FestivalPresentationController();
    const minute = LANTERN_OCCURRENCE.windows[0].startMinute + 30;
    const first = controller.at(minute);
    expect(controller.at(minute)).toBe(first);
    expect(controller.at(minute + 1)).not.toBe(first);
  });

  it("只列出正在筹备、正在举行或近期开场的节庆", () => {
    const controller = new FestivalPresentationController(FESTIVALS);
    const first = LANTERN_OCCURRENCE.windows[0];
    const states = controller.at(first.startMinute + 60, 24 * 60);
    expect(states.length).toBeGreaterThan(0);
    expect(states.every((state) => state.phase === "active" || state.phase === "preparing")).toBe(true);
    expect(states.some((state) => state.festivalId === "lantern-festival")).toBe(true);
  });
});
