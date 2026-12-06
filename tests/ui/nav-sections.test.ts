import { describe, expect, it } from "vitest";
import { NAV_SECTIONS, navEntry } from "../../src/ui/shell/nav-sections";

describe("navigation sections", () => {
  it("lists the nine sections in reading order", () => {
    expect(NAV_SECTIONS.map((entry) => entry.id)).toEqual([
      "overview",
      "buildings",
      "residents",
      "economy",
      "transport",
      "events",
      "environment",
      "venues",
      "analysis",
    ]);
  });

  it("gives every section a label and a hint", () => {
    for (const entry of NAV_SECTIONS) {
      expect(entry.label.length).toBeGreaterThan(1);
      expect(entry.hint.length).toBeGreaterThan(2);
    }
  });

  it("marks the nine sections with 甲乙丙 ordinals", () => {
    expect(NAV_SECTIONS.map((entry) => entry.ordinal)).toEqual([
      "甲",
      "乙",
      "丙",
      "丁",
      "戊",
      "己",
      "庚",
      "辛",
      "壬",
    ]);
  });

  it("resolves a section back to its entry", () => {
    for (const entry of NAV_SECTIONS) expect(navEntry(entry.id)).toBe(entry);
  });
});
