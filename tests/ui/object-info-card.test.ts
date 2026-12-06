import { describe, expect, it } from "vitest";
import {
  CARD_GAP,
  CARD_MARGIN,
  buildObjectSummary,
  placeCard,
  type SummaryInput,
} from "../../src/ui/shell/ObjectInfoCard";

const VIEW = { width: 1440, height: 900 };
const SIZE = { width: 288, height: 132 };

describe("placeCard", () => {
  it("sits above the anchor when there is room", () => {
    const placement = placeCard({ x: 720, y: 600 }, SIZE, VIEW);
    expect(placement.side).toBe("above");
    expect(placement.x).toBe(576);
    expect(placement.y).toBe(600 - CARD_GAP - SIZE.height);
  });

  it("flips below when the object is near the top edge", () => {
    const placement = placeCard({ x: 720, y: 100 }, SIZE, VIEW);
    expect(placement.side).toBe("below");
    expect(placement.y).toBe(100 + CARD_GAP);
  });

  it("clamps against the left and right edges", () => {
    expect(placeCard({ x: 20, y: 600 }, SIZE, VIEW).x).toBe(CARD_MARGIN);
    expect(placeCard({ x: 1420, y: 600 }, SIZE, VIEW).x).toBe(VIEW.width - SIZE.width - CARD_MARGIN);
  });

  it("clamps against the bottom edge after flipping", () => {
    const short = { width: 1440, height: 200 };
    const placement = placeCard({ x: 720, y: 150 }, SIZE, short);
    expect(placement.side).toBe("below");
    expect(placement.y).toBe(short.height - SIZE.height - CARD_MARGIN);
  });

  it("never leaves the viewport when the card is larger than it", () => {
    const tiny = { width: 200, height: 100 };
    const placement = placeCard({ x: 100, y: 50 }, SIZE, tiny);
    expect(placement.x).toBe(CARD_MARGIN);
    expect(placement.y).toBe(CARD_MARGIN);
  });

  it("keeps the card off the object on both sides", () => {
    const above = placeCard({ x: 700, y: 500 }, SIZE, VIEW);
    expect(500 - (above.y + SIZE.height)).toBe(CARD_GAP);
    const below = placeCard({ x: 700, y: 80 }, SIZE, VIEW);
    expect(below.y - 80).toBe(CARD_GAP);
  });
});

const PLACEHOLDER = /未(?:知|定)|占位|placeholder|undefined|null|NaN|TODO|待补|—/i;

function resolvedText(input: SummaryInput): string {
  const summary = buildObjectSummary(input);
  return [summary.kind, summary.title, ...summary.facts].join(" ");
}

describe("buildObjectSummary", () => {
  it("describes a building from its massing and its shop board", () => {
    const summary = buildObjectSummary({
      type: "building",
      id: "bldg-0018",
      building: { floors: 3, height: 9.4, footprintArea: 120.4, board: "樊楼", note: "临河" },
    });
    expect(summary.kind).toBe("建筑");
    expect(summary.title).toBe("樊楼");
    expect(summary.facts[0]).toBe("3 层 · 9 m");
    expect(summary.facts[1]).toBe("占地 120 ㎡");
    expect(summary.facts[2]).toBe("临河");
  });

  it("falls back to the id when a building carries no shop board", () => {
    const summary = buildObjectSummary({
      type: "compound",
      id: "compound-01",
      building: { floors: 2, height: 7.2, footprintArea: 64 },
    });
    expect(summary.kind).toBe("组团");
    expect(summary.title).toBe("compound-01");
    expect(summary.facts).toHaveLength(2);
  });

  it("names the archetype when a boardless building has one", () => {
    const summary = buildObjectSummary({
      type: "building",
      id: "bldg-0024",
      building: { floors: 1, height: 3, footprintArea: 88, archetypeLabel: "四合院宅邸" },
    });
    expect(summary.title).toBe("四合院宅邸 bldg-0024");
  });

  it("describes a resident from the snapshot row", () => {
    const summary = buildObjectSummary({
      type: "resident",
      id: "res-0748",
      resident: {
        name: "王仲甫",
        age: 34,
        occupationName: "脚店伙计",
        householdName: "王家",
        activityLabel: "坐憩",
        locationLabel: "州桥南街",
      },
    });
    expect(summary.kind).toBe("居民");
    expect(summary.title).toBe("王仲甫");
    expect(summary.facts).toEqual(["34 岁 · 脚店伙计", "王家 · 坐憩", "所在 州桥南街"]);
  });

  it("describes a vehicle from its live transform", () => {
    const summary = buildObjectSummary({
      type: "vehicle",
      id: "vh-0000",
      vehicle: { label: "太平车 vh-0000", load: 12, capacity: 20, crew: 2, hasRoute: true },
    });
    expect(summary.kind).toBe("车马");
    expect(summary.title).toBe("太平车 vh-0000");
    expect(summary.facts).toEqual(["在途 · 载 12/20", "随行 2 人"]);
  });

  it("describes a vessel, including her mast", () => {
    const summary = buildObjectSummary({
      type: "vessel",
      id: "bt-000",
      vessel: { label: "客船 bt-000", cargo: 3, capacity: 8, crew: 4, hasRoute: false, mastHeight: 9.2 },
    });
    expect(summary.kind).toBe("舟船");
    expect(summary.facts).toEqual(["停泊 · 载 3/8", "船工 4 人 · 桅高 9 m"]);
  });

  it("describes a running event and its venue", () => {
    const summary = buildObjectSummary({
      type: "event",
      id: "edge-004",
      event: {
        name: "州桥夜市",
        statusLabel: "进行中",
        participants: 40,
        capacity: 120,
        venueId: "venue-road-edge-12",
      },
    });
    expect(summary.kind).toBe("节庆");
    expect(summary.title).toBe("州桥夜市");
    expect(summary.facts).toEqual(["进行中 · 到场 40/120 人", "场地 venue-road-edge-12"]);
  });

  it("describes a shop and a venue from the facts handed in", () => {
    const shop = buildObjectSummary({
      type: "business",
      id: "biz-0012",
      business: { name: "孙家茶坊", statusLabel: "营业中", staffCount: 4, onDutyCount: 3, openMinute: 480, closeMinute: 1140 },
    });
    expect(shop.facts).toEqual(["营业中 · 在岗 3/4 人", "营业 08:00–19:00"]);

    const venue = buildObjectSummary({ type: "venue", id: "venue-dock-2", venue: { label: "码头", referenceId: "dock-2" } });
    expect(venue.kind).toBe("场地");
    expect(venue.title).toBe("码头");
    expect(venue.facts).toEqual(["取自 dock-2"]);
  });

  it("offers real text with no placeholder for every resolved kind", () => {
    const inputs: SummaryInput[] = [
      { type: "building", id: "b1", building: { floors: 2, height: 6.8, footprintArea: 88 } },
      {
        type: "resident",
        id: "res-0001",
        resident: { name: "李氏", age: 41, occupationName: "厨娘", householdName: "李家", activityLabel: "治膳", locationLabel: "樊楼" },
      },
      { type: "business", id: "biz-1", business: { name: "张家布铺", statusLabel: "营业中", staffCount: 2, onDutyCount: 2, openMinute: 420, closeMinute: 1020 } },
      { type: "vehicle", id: "vh-0001", vehicle: { label: "独轮车 vh-0001", load: 1, capacity: 4, crew: 1, hasRoute: false } },
      { type: "vessel", id: "bt-001", vessel: { label: "货船 bt-001", cargo: 0, capacity: 12, crew: 3, hasRoute: false, mastHeight: 7 } },
      { type: "event", id: "edge-005", event: { name: "放灯", statusLabel: "筹备中", participants: 0, capacity: 60, venueId: "venue-park-g7" } },
      { type: "venue", id: "venue-road-edge-3", venue: { label: "街巷", referenceId: "edge-3" } },
    ];
    for (const input of inputs) {
      const summary = buildObjectSummary(input);
      expect(summary.facts.length).toBeGreaterThan(0);
      expect(summary.title.length).toBeGreaterThan(0);
      expect(PLACEHOLDER.test(resolvedText(input))).toBe(false);
    }
  });

  it("keeps only the id when the object could not be resolved", () => {
    const summary = buildObjectSummary({ type: "event", id: "edge-404" });
    expect(summary.kind).toBe("节庆");
    expect(summary.title).toBe("edge-404");
    expect(summary.facts).toEqual([]);
  });
});
