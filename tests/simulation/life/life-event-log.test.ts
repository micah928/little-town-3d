import { describe, expect, it } from "vitest";
import { LifeEventLog } from "../../../src/simulation/life/life-event-log";

describe("life event log", () => {
  it("keeps the newest events first and bounds memory", () => {
    const log = new LifeEventLog();
    for (let index = 0; index < 100; index += 1) {
      log.push({ kind: "visit-enter", atMinute: index, label: `到访 ${index}` });
    }
    expect(log.size()).toBe(80);
    const recent = log.recent(12);
    expect(recent).toHaveLength(12);
    expect(recent[0].atMinute).toBe(99);
    expect(recent[11].atMinute).toBe(88);
    expect(recent[0].id).not.toBe(recent[1].id);
  });

  it("is JSON-safe and clears deterministically", () => {
    const log = new LifeEventLog();
    log.push({ kind: "market-browse", atMinute: 600, residentId: "r-1", locationId: "edge-1", label: "逛市 商业主街" });
    const event = log.recent(1)[0];
    expect(JSON.parse(JSON.stringify(event))).toEqual(event);
    log.clear();
    expect(log.size()).toBe(0);
    expect(log.recent()).toEqual([]);
  });
});
