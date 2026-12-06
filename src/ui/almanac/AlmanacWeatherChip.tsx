/**
 * 天候 — the one weather reading the board shows: a line-drawn glyph, a word and
 * a degree count. The glyphs are the same 48-unit ink-line set as the solar
 * terms: no emoji, no icon font, no colour fill. The degree is rounded for
 * reading only, never for the simulation.
 */
import type { ReactElement } from "react";
import "./weather-chip.css";

export interface AlmanacWeatherReading {
  /** Machine word, e.g. "light-rain"; carried as a data attribute and picks the glyph. */
  condition: string;
  /** 「微雨」 — drawn as-is. */
  label: string;
  temperatureC: number;
}

export type AlmanacWeatherChipProps = AlmanacWeatherReading;

const INK = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

/** Three crossing lines make a six-armed flake; the same mark as 小雪 / 大雪. */
function flake(cx: number, cy: number, radius: number): ReactElement {
  const diagonal = radius * 0.58;
  const d =
    "M" + cx + " " + (cy - radius) + "v" + radius * 2 +
    "M" + (cx - radius) + " " + cy + "h" + radius * 2 +
    "M" + (cx - diagonal) + " " + (cy - diagonal) + "l" + diagonal * 2 + " " + diagonal * 2 +
    "M" + (cx + diagonal) + " " + (cy - diagonal) + "l-" + diagonal * 2 + " " + diagonal * 2;
  return (
    <g key={cx + ":" + cy}>
      <path d={d} />
      <circle cx={cx} cy={cy} r={1.1} fill="currentColor" stroke="none" />
    </g>
  );
}

const CLOUD = "M13 27h20a5.4 5.4 0 0 0 1-10.7 8.6 8.6 0 0 0-16.8-.6A5.8 5.8 0 0 0 13 27Z";
const BANK = "M10 31h26a6 6 0 0 0 1-11.9 10 10 0 0 0-19.6-.7A6.5 6.5 0 0 0 10 31Z";

const WEATHER_GLYPHS: Record<string, () => ReactElement> = {
  clear: () => (
    <>
      <circle cx="24" cy="24" r="9" />
      <path d="M24 5v5M24 38v5M5 24h5M38 24h5M10.6 10.6l3.6 3.6M33.8 33.8l3.6 3.6M37.4 10.6l-3.6 3.6M14.2 33.8l-3.6 3.6" />
    </>
  ),
  cloudy: () => (
    <>
      <circle cx="15" cy="15" r="5" />
      <path d="M15 5.5v3M15 21.5v3M5.5 15h3M21.5 15h3" />
      <path d={BANK} transform="translate(4 6)" />
    </>
  ),
  overcast: () => (
    <>
      <path d={BANK} transform="translate(0 -2)" />
      <path d="M14 36h20M18 41h12" opacity="0.7" />
    </>
  ),
  "light-rain": () => (
    <>
      <path d={CLOUD} />
      <path d="M17 31l-2 6M25 31l-2 6M33 31l-2 6" />
    </>
  ),
  "moderate-rain": () => (
    <>
      <path d={CLOUD} />
      <path d="M15 31l-2.5 8M21.5 31l-2.5 8M28 31l-2.5 8M34.5 31l-2.5 8" />
    </>
  ),
  "heavy-rain": () => (
    <>
      <path d={CLOUD} />
      <path d="M13 30l-3 10M19.5 30l-3 10M26 30l-3 10M32.5 30l-3 10M39 30l-3 10" />
      <path d="M17 42l-1 3M24 42l-1 3M31 42l-1 3" strokeWidth={1.7} />
    </>
  ),
  fog: () => (
    <>
      <path d="M7 16c5-3 9 3 14 0s9-3 14 0 6 1 6 0" />
      <path d="M10 25c5-3 9 3 14 0s8-3 13 0" />
      <path d="M7 34c5-3 9 3 14 0s9-3 14 0" opacity="0.75" />
    </>
  ),
  snow: () => (
    <>
      {flake(24, 21, 11)}
      {flake(11, 11, 4.4)}
      {flake(38, 34, 4.8)}
      <path d="M6 42h36" opacity="0.5" strokeWidth={1.6} />
    </>
  ),
};

/** The drawing alone; unknown conditions fall back to the word, never a guess. */
function WeatherGlyph({ condition }: { condition: string }): ReactElement | null {
  const art = WEATHER_GLYPHS[condition];
  if (!art) return null;
  return (
    <svg
      className="alm-weather__glyph"
      width="18"
      height="18"
      viewBox="0 0 48 48"
      aria-hidden="true"
      focusable="false"
    >
      <g {...INK}>{art()}</g>
    </svg>
  );
}

/** 「雪 -1°」 — one glyph and one text node, so the row stays a sentence. */
export function AlmanacWeatherChip({
  condition,
  label,
  temperatureC,
}: AlmanacWeatherChipProps): ReactElement {
  const degrees = Math.round(temperatureC);
  const word = label.trim() === "" ? condition : label;
  return (
    <span className="alm-weather" data-condition={condition} title={"天候 · " + word + " " + degrees + "°"}>
      <WeatherGlyph condition={condition} />
      <span className="alm-weather__text">{word} {degrees}°</span>
    </span>
  );
}
