import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AlmanacWeatherChip } from "../../src/ui/almanac/AlmanacWeatherChip";
import { WEATHER_LABELS, WEATHER_TYPES } from "../../src/simulation/weather/weather-types";

function markup(condition: string, label: string, temperatureC: number): string {
  return renderToStaticMarkup(
    createElement(AlmanacWeatherChip, { condition, label, temperatureC }),
  );
}

describe("天候芯片", () => {
  it("八态各有一幅线描图案，未知态退回文字", () => {
    for (const condition of WEATHER_TYPES) {
      const html = markup(condition, WEATHER_LABELS[condition], 0);
      expect(html, condition).toContain('data-condition="' + condition + '"');
      expect(html, condition).toContain("<svg");
      expect(html, condition).toContain("viewBox=\"0 0 48 48\"");
    }
    const unknown = markup("hail", "雹", 2);
    expect(unknown).not.toContain("<svg");
    expect(unknown).toContain("雹 2°");
  });

  it("雪是六臂线描雪花，不是 Emoji", () => {
    const html = markup("snow", "雪", -1.4);
    expect(html).toContain("雪 -1°");
    expect(html).toContain("M24 10v22");
    expect(html).toContain("M13 21h22");
    expect(html).toContain("aria-hidden=\"true\"");
    expect(html).not.toMatch(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u);
  });
});
