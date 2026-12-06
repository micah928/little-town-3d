import { describe, expect, it } from "vitest";
import { SEASONS, SOLAR_TERMS } from "../../src/simulation/calendar/calendar-types";
import {
  SEASON_TERM_GROUPS,
  SOLAR_TERM_GLYPHS,
  seasonOfTerm,
  solarTermGlyphId,
  termOrdinal,
} from "../../src/ui/calendar/solar-term-visuals";

describe("二十四节气 visuals", () => {
  it("keeps the standard order and covers all twenty-four terms", () => {
    expect(SOLAR_TERM_GLYPHS).toHaveLength(24);
    expect(SOLAR_TERM_GLYPHS.map((glyph) => glyph.term)).toEqual([...SOLAR_TERMS]);
  });

  it("gives every term a unique, non-empty glyph id", () => {
    const ids = SOLAR_TERM_GLYPHS.map((glyph) => glyph.id);
    expect(new Set(ids).size).toBe(24);
    for (const id of ids) {
      expect(id.trim().length).toBeGreaterThan(0);
      expect(id).toMatch(/^[a-z][a-z0-9-]*$/);
    }
  });

  it("names a motif for every glyph", () => {
    for (const glyph of SOLAR_TERM_GLYPHS) {
      expect(glyph.motif.trim().length).toBeGreaterThan(0);
    }
  });

  it("splits four seasons of six terms each, in calendar order", () => {
    for (const season of SEASONS) {
      expect(SEASON_TERM_GROUPS[season]).toHaveLength(6);
    }
    expect(SEASONS.flatMap((season) => [...SEASON_TERM_GROUPS[season]])).toEqual([...SOLAR_TERMS]);
  });

  it("places each term in the right season and ordinals", () => {
    expect(seasonOfTerm("立春")).toBe("spring");
    expect(seasonOfTerm("谷雨")).toBe("spring");
    expect(seasonOfTerm("大暑")).toBe("summer");
    expect(seasonOfTerm("霜降")).toBe("autumn");
    expect(seasonOfTerm("大寒")).toBe("winter");
    expect(termOrdinal("立春")).toBe(1);
    expect(termOrdinal("夏至")).toBe(10);
    expect(termOrdinal("秋分")).toBe(16);
    expect(termOrdinal("大寒")).toBe(24);
  });

  it("exposes the same id the glyph table holds", () => {
    for (const glyph of SOLAR_TERM_GLYPHS) {
      expect(solarTermGlyphId(glyph.term)).toBe(glyph.id);
    }
  });
});
