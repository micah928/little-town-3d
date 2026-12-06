import { describe, expect, it } from "vitest";
import { hanDay, hanNumber } from "../../src/ui/labels/bianjing-labels";

describe("hanNumber", () => {
  it("keeps the four-digit forms the panels already use", () => {
    expect(hanNumber(0)).toBe("零");
    expect(hanNumber(7)).toBe("七");
    expect(hanNumber(10)).toBe("十");
    expect(hanNumber(30)).toBe("三十");
    expect(hanNumber(1200)).toBe("一千二百");
    expect(hanNumber(8147)).toBe("八千一百四十七");
  });

  it("carries place values past 千 instead of printing undefined", () => {
    expect(hanNumber(10001)).toBe("一万零一");
    expect(hanNumber(1000001)).toBe("一百万零一");
    expect(hanNumber(338147)).toBe("三十三万八千一百四十七");
    expect(hanNumber(123456789)).toBe("一亿二千三百四十五万六千七百八十九");
    expect(hanNumber(100000000)).toBe("一亿");
  });

  it("never emits undefined for a day index", () => {
    for (const day of [1, 99, 9999, 10000, 202611, 338147]) {
      expect(hanNumber(day)).not.toContain("undefined");
      expect(hanNumber(day).length).toBeGreaterThan(0);
    }
  });
});

describe("hanDay", () => {
  it("reads as a lunar day label", () => {
    expect(hanDay(19)).toBe("十九日");
    expect(hanDay(1)).toBe("一日");
  });
});
