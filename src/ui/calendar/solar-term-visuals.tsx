/**
 * 二十四节气 as twenty-four separate ink-line drawings — a willow bud, rain
 * threads, an awakening insect, and so on. No shared circle with a swapped
 * label: the shape has to carry the meaning on its own.
 *
 * The drawings live in a 48 × 48 box and paint with CSS variables so a parent
 * can retune paper, ink and gold without touching the paths.
 */
import type { ReactElement } from "react";
import {
  SEASONS,
  SOLAR_TERMS,
  type Season,
  type SolarTerm,
} from "../../simulation/calendar/calendar-types";

const INK = {
  fill: "none",
  stroke: "var(--st-ink, #2f2a24)",
  strokeWidth: 1.6,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

const GOLD = {
  fill: "none",
  stroke: "var(--st-gold, #b0863f)",
  strokeWidth: 1.4,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

const WASH = { fill: "var(--st-wash, rgba(176, 134, 63, 0.16))", stroke: "none" } as const;
const SEAL = { fill: "var(--st-seal, #9e3b32)", stroke: "none" } as const;

export interface SolarTermGlyphSpec {
  term: SolarTerm;
  /** Stable, unique id; the tests pin both properties. */
  id: string;
  /** The picture in one word. */
  motif: string;
}

const GLYPH_SPECS: Record<SolarTerm, { id: string; motif: string }> = {
  立春: { id: "willow-bud", motif: "柳芽" },
  雨水: { id: "rain-threads", motif: "雨丝" },
  惊蛰: { id: "waking-insect", motif: "虫" },
  春分: { id: "spring-bloom", motif: "花" },
  清明: { id: "hanging-willow", motif: "柳" },
  谷雨: { id: "grain-rain", motif: "雨" },
  立夏: { id: "lotus-leaf", motif: "荷" },
  小满: { id: "wheat-ear", motif: "麦" },
  芒种: { id: "grain-awns", motif: "芒" },
  夏至: { id: "noon-gnomon", motif: "日" },
  小暑: { id: "folding-fan", motif: "扇" },
  大暑: { id: "blazing-sun", motif: "日" },
  立秋: { id: "falling-leaf", motif: "叶" },
  处暑: { id: "cloud-bank", motif: "云" },
  白露: { id: "dew-drop", motif: "露" },
  秋分: { id: "balanced-moon", motif: "月" },
  寒露: { id: "chrysanthemum", motif: "菊" },
  霜降: { id: "frost-crystal", motif: "霜" },
  立冬: { id: "charcoal-stove", motif: "炉" },
  小雪: { id: "light-snow", motif: "雪" },
  大雪: { id: "snow-laden-tree", motif: "雪" },
  冬至: { id: "plum-blossom", motif: "梅" },
  小寒: { id: "icicles", motif: "冰" },
  大寒: { id: "cold-wind", motif: "寒" },
};

/** The twenty-four in calendar order, one entry per term. */
export const SOLAR_TERM_GLYPHS: readonly SolarTermGlyphSpec[] = SOLAR_TERMS.map((term) => ({
  term,
  ...GLYPH_SPECS[term],
}));

/** Six terms per season, so the groups are slices of the one calendar order. */
const TERMS_PER_SEASON = SOLAR_TERMS.length / SEASONS.length;

function termsOfSeason(season: Season): readonly SolarTerm[] {
  const index = SEASONS.indexOf(season);
  return SOLAR_TERMS.slice(index * TERMS_PER_SEASON, (index + 1) * TERMS_PER_SEASON);
}

/** Four seasons of six terms; concatenating the groups gives calendar order. */
export const SEASON_TERM_GROUPS: Record<Season, readonly SolarTerm[]> = {
  spring: termsOfSeason("spring"),
  summer: termsOfSeason("summer"),
  autumn: termsOfSeason("autumn"),
  winter: termsOfSeason("winter"),
};

export function seasonOfTerm(term: SolarTerm): Season {
  for (const season of SEASONS) {
    if (SEASON_TERM_GROUPS[season].includes(term)) return season;
  }
  return "spring";
}

/** 1 … 24, 立春 first. */
export function termOrdinal(term: SolarTerm): number {
  return SOLAR_TERMS.indexOf(term) + 1;
}

function Snowflake({ x, y, r }: { x: number; y: number; r: number }): ReactElement {
  const diag = r * 0.7;
  return (
    <g {...GOLD} strokeWidth={1.1}>
      <path d={"M" + x + " " + (y - r) + "v" + 2 * r} />
      <path d={"M" + (x - r) + " " + y + "h" + 2 * r} />
      <path d={"M" + (x - diag) + " " + (y - diag) + "l" + 2 * diag + " " + 2 * diag} />
      <path d={"M" + (x + diag) + " " + (y - diag) + "l-" + 2 * diag + " " + 2 * diag} />
    </g>
  );
}

function Blossom({ cx, cy }: { cx: number; cy: number }): ReactElement {
  return (
    <g transform={"translate(" + cx + " " + cy + ")"}>
      <circle cx="0" cy="-4" r="2.4" {...GOLD} />
      <circle cx="3.8" cy="-1.2" r="2.4" {...GOLD} />
      <circle cx="2.4" cy="3.2" r="2.4" {...GOLD} />
      <circle cx="-2.4" cy="3.2" r="2.4" {...GOLD} />
      <circle cx="-3.8" cy="-1.2" r="2.4" {...GOLD} />
      <circle cx="0" cy="0" r="1.2" {...SEAL} />
    </g>
  );
}

const ART: Record<SolarTerm, () => ReactElement> = {
  立春: () => (
    <>
      <path d="M10 42C17 33 22 25 31 12" {...INK} />
      <path d="M20 31c-4-1-7 1-8 4" {...INK} strokeWidth={1.3} />
      <path d="M23 26c1-4 4-6 8-6-1 4-4 6-8 6Z" {...WASH} />
      <path d="M23 26c1-4 4-6 8-6-1 4-4 6-8 6Z" {...GOLD} />
      <circle cx="17" cy="35" r="2.4" {...WASH} />
      <circle cx="17" cy="35" r="1.1" {...SEAL} />
    </>
  ),
  雨水: () => (
    <>
      <path d="M12 22c-3 0-5-2-5-5 0-3 3-5 6-5 1-4 5-6 9-5 3 1 5 3 6 6 4 0 6 2 6 5 0 2-2 4-5 4Z" {...INK} />
      <path d="M14 27l-2 7M21 27l-2 8M28 27l-2 7M35 27l-2 8" {...GOLD} />
      <path d="M10 41h10M26 41h12" {...INK} strokeWidth={1.1} />
    </>
  ),
  惊蛰: () => (
    <>
      <path d="M4 39h40" {...INK} />
      <path d="M4 39l6-4 4 3 6-5 4 4" {...GOLD} strokeWidth={1.2} />
      <ellipse cx="23" cy="27" rx="7" ry="4" {...WASH} />
      <ellipse cx="23" cy="27" rx="7" ry="4" {...INK} />
      <circle cx="33" cy="26" r="2.6" {...INK} />
      <path d="M35 24l4-4M35.5 27.5l5-.6" {...INK} strokeWidth={1.2} />
      <path d="M18 31l-2 6M23 31v6M28 31l2 6" {...GOLD} strokeWidth={1.2} />
    </>
  ),
  春分: () => (
    <>
      <path d="M6 33h36" {...GOLD} strokeWidth={1} strokeDasharray="3 4" />
      <path d="M24 27v14" {...INK} />
      <path d="M24 34c-5 0-7-3-7-3M24 37c5 0 7-3 7-3" {...GOLD} strokeWidth={1.2} />
      <circle cx="24" cy="14" r="3.2" {...WASH} />
      <circle cx="18.4" cy="18.2" r="3.2" {...WASH} />
      <circle cx="29.6" cy="18.2" r="3.2" {...WASH} />
      <circle cx="20" cy="25" r="3.2" {...WASH} />
      <circle cx="28" cy="25" r="3.2" {...WASH} />
      <circle cx="24" cy="14" r="3.2" {...GOLD} />
      <circle cx="18.4" cy="18.2" r="3.2" {...GOLD} />
      <circle cx="29.6" cy="18.2" r="3.2" {...GOLD} />
      <circle cx="20" cy="25" r="3.2" {...GOLD} />
      <circle cx="28" cy="25" r="3.2" {...GOLD} />
      <circle cx="24" cy="20" r="2" {...SEAL} />
    </>
  ),
  清明: () => (
    <>
      <path d="M8 10C16 5 32 5 40 11" {...INK} />
      <path d="M12 9c-1 8-2 14-3 20M17 8c0 9 0 16-1 22M22 7c1 9 1 16 1 23M27 7c1 8 2 15 2 22M33 8c1 7 3 13 4 19M38 10c2 6 3 11 3 17" {...GOLD} strokeWidth={1.2} />
      <path d="M9 20h3M14 24h3M19 22h3M25 26h3M31 24h3M36 21h3" {...INK} strokeWidth={1} />
      <path d="M4 41c6-6 12-6 18-2 4-3 10-2 14 2" {...INK} strokeWidth={1.2} />
    </>
  ),
  谷雨: () => (
    <>
      <path d="M14 8c2 3 2 6 0 7-2-1-2-4 0-7ZM24 5c2 3 2 6 0 7-2-1-2-4 0-7ZM34 9c2 3 2 6 0 7-2-1-2-4 0-7Z" {...GOLD} />
      <path d="M20 42c0-8 1-13 3-17M23 31c-4 0-6-3-6-6M23 27c4 0 6-3 6-6" {...INK} />
      <path d="M32 42c0-6 1-10 2-13M34 35c3 0 5-2 5-4" {...INK} strokeWidth={1.3} />
      <path d="M8 42h6M38 42h4" {...INK} strokeWidth={1.1} />
    </>
  ),
  立夏: () => (
    <>
      <circle cx="24" cy="21" r="12" {...WASH} />
      <circle cx="24" cy="21" r="12" {...INK} />
      <path d="M24 21L34 12" {...INK} />
      <path d="M24 21L14 16M24 21L17 28M24 21L30 31M24 21V10" {...GOLD} strokeWidth={1.1} />
      <path d="M24 33v8" {...INK} />
      <path d="M6 42h8M20 44h8M34 42h8" {...GOLD} strokeWidth={1.1} />
    </>
  ),
  小满: () => (
    <>
      <path d="M14 43C19 33 23 22 30 9" {...INK} />
      <path d="M20 32c-4-1-6-3-6-6 3 0 5 2 6 6ZM23 30c4-1 6-3 6-6-3 0-5 2-6 6Z" {...GOLD} />
      <path d="M23 26c-4-1-6-3-6-6 3 0 5 2 6 6ZM26 24c4-1 6-3 6-6-3 0-5 2-6 6Z" {...GOLD} />
      <path d="M26 19c-4-1-5-3-5-6 3 0 5 2 5 6ZM29 17c4-1 5-3 5-6-3 0-5 2-5 6Z" {...GOLD} />
      <path d="M30 9l3-6" {...INK} strokeWidth={1.2} />
    </>
  ),
  芒种: () => (
    <>
      <path d="M24 22c-3 4-3 9 0 12 3-3 3-8 0-12Z" {...WASH} />
      <path d="M24 22c-3 4-3 9 0 12 3-3 3-8 0-12Z" {...INK} />
      <path d="M24 22L12 5M24 22L20 3M24 22L28 2M24 22L36 5" {...GOLD} strokeWidth={1.3} />
      <path d="M24 34v8" {...INK} />
      <path d="M10 44h28" {...INK} strokeWidth={1.2} />
    </>
  ),
  夏至: () => (
    <>
      <circle cx="24" cy="14" r="6" {...WASH} />
      <circle cx="24" cy="14" r="6" {...GOLD} strokeWidth={1.7} />
      <path d="M24 4v3M13 14h3M32 14h3M16.5 6.5l2 2M31.5 6.5l-2 2" {...GOLD} strokeWidth={1.2} />
      <path d="M10 41h28" {...INK} />
      <path d="M24 41V20" {...INK} />
      <path d="M24 41h7" {...GOLD} strokeWidth={2} />
      <path d="M14 41a10 10 0 0 1 20 0" {...GOLD} strokeWidth={1} strokeDasharray="2 3" />
    </>
  ),
  小暑: () => (
    <>
      <path d="M24 10L9 35a26 26 0 0 0 30 0Z" {...WASH} />
      <path d="M24 10L9 35a26 26 0 0 0 30 0Z" {...INK} />
      <path d="M24 10L15 39M24 10v31M24 10l9 29" {...INK} strokeWidth={1.1} />
      <path d="M24 41v6" {...INK} />
      <circle cx="24" cy="10" r="1.4" {...SEAL} />
    </>
  ),
  大暑: () => (
    <>
      <circle cx="24" cy="16" r="8" {...WASH} />
      <circle cx="24" cy="16" r="8" {...GOLD} strokeWidth={1.7} />
      <circle cx="24" cy="16" r="4.2" {...GOLD} strokeWidth={1} />
      <path d="M24 3v3M24 26v3M11 16h3M34 16h3M14.5 6.5l2 2M33.5 6.5l-2 2M14.5 25.5l2-2M33.5 25.5l-2-2" {...GOLD} strokeWidth={1.2} />
      <path d="M7 35c3-3 6-3 9 0s6 3 9 0 6-3 9 0 5 3 7 0" {...INK} strokeWidth={1.2} />
      <path d="M9 41c3-3 6-3 9 0s6 3 9 0 6-3 9 0" {...GOLD} strokeWidth={1.1} />
    </>
  ),
  立秋: () => (
    <>
      <path d="M12 10c9-2 17 4 20 14-9 3-17-3-20-14Z" {...WASH} />
      <path d="M12 10c9-2 17 4 20 14-9 3-17-3-20-14Z" {...INK} />
      <path d="M15 12l12 11" {...INK} strokeWidth={1.1} />
      <path d="M19 17l-2 6M24 20l-2 6" {...GOLD} strokeWidth={1} />
      <path d="M8 27c-2 4-1 8 2 11M36 9c3-2 6-1 8 2" {...GOLD} strokeWidth={1} strokeDasharray="3 4" />
      <path d="M6 44h36" {...INK} strokeWidth={1.1} />
    </>
  ),
  处暑: () => (
    <>
      <path d="M29 15a7 7 0 0 1 7 7" {...GOLD} strokeWidth={1.2} />
      <path d="M6 27c0-3 3-5 7-4 2-3 7-3 9 0 4-1 7 1 7 4-1 2-3 3-6 3H11c-3 0-5-1-5-3Z" {...INK} />
      <path d="M12 35c0-3 3-4 6-3 2-2 6-2 8 0 3-1 5 1 5 3-1 2-3 3-6 3h-8c-3 0-5-1-5-3Z" {...GOLD} />
      <path d="M7 42h30" {...INK} strokeWidth={1.1} />
      <path d="M12 47h10M30 47h8" {...GOLD} strokeWidth={1} />
    </>
  ),
  白露: () => (
    <>
      <path d="M12 42c0-10 4-16 8-19M20 42c0-8 3-13 6-15M30 42c0-7 3-12 7-14" {...INK} strokeWidth={1.3} />
      <path d="M24 18c4 6 6 9 6 12a6 6 0 0 1-12 0c0-3 2-6 6-12Z" {...WASH} />
      <path d="M24 18c4 6 6 9 6 12a6 6 0 0 1-12 0c0-3 2-6 6-12Z" {...GOLD} />
      <circle cx="16" cy="31" r="1.2" {...SEAL} />
      <circle cx="34" cy="33" r="1.2" {...SEAL} />
      <path d="M6 42h36" {...INK} strokeWidth={1.2} />
    </>
  ),
  秋分: () => (
    <>
      <path d="M29 7a13 13 0 1 0 10 23A15 15 0 0 1 29 7Z" {...WASH} />
      <path d="M29 7a13 13 0 1 0 10 23A15 15 0 0 1 29 7Z" {...GOLD} />
      <path d="M4 24h40" {...GOLD} strokeWidth={1} strokeDasharray="4 4" />
      <path d="M11 12v4M9 14h4" {...INK} strokeWidth={1.1} />
      <path d="M8 38h32" {...INK} strokeWidth={1.1} />
    </>
  ),
  寒露: () => (
    <>
      <circle cx="24" cy="21" r="7" {...WASH} />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
        <ellipse
          key={angle}
          cx="24"
          cy="12"
          rx="2.1"
          ry="4.6"
          transform={"rotate(" + angle + " 24 21)"}
          {...GOLD}
        />
      ))}
      <circle cx="24" cy="21" r="2.4" {...SEAL} />
      <path d="M24 29v14" {...INK} />
      <path d="M24 36c-5-1-7-4-7-7 4 1 6 3 7 7Z" {...GOLD} strokeWidth={1.2} />
    </>
  ),
  霜降: () => (
    <>
      <path d="M16 21v16M8.5 25l15 8M23.5 25l-15 8" {...GOLD} strokeWidth={1.1} />
      <path d="M34 27v12M29 31l10 4M39 31l-10 4" {...INK} strokeWidth={1} />
      <path d="M16 27l-2 2M16 33l2 2M11 29l-1 3M21 33l2 1" {...INK} strokeWidth={0.9} />
      <path d="M5 43h38" {...INK} strokeWidth={1.2} />
    </>
  ),
  立冬: () => (
    <>
      <path d="M12 27h24l-4 10H16Z" {...WASH} />
      <path d="M12 27h24l-4 10H16Z" {...INK} />
      <path d="M10 27h28" {...INK} />
      <path d="M18 37l-2 5M24 37v5M30 37l2 5" {...INK} />
      <circle cx="19" cy="31" r="1.3" {...SEAL} />
      <circle cx="24" cy="32" r="1.5" {...SEAL} />
      <circle cx="29" cy="31" r="1.3" {...SEAL} />
      <path d="M20 23c2-2 0-4 2-7M27 23c2-3 0-5 2-8" {...GOLD} />
    </>
  ),
  小雪: () => (
    <>
      <path d="M8 27l10-9 10 9" {...INK} />
      <path d="M12 27v11h12V27" {...INK} />
      <Snowflake x={32} y={13} r={4} />
      <Snowflake x={38} y={24} r={3} />
      <Snowflake x={30} y={33} r={2.6} />
      <path d="M4 40c8-3 16-3 24 0 6 2 12 2 16 0" {...INK} strokeWidth={1.1} />
    </>
  ),
  大雪: () => (
    <>
      <path d="M17 43V21M17 30l-7-6M17 26l7-5M17 35l6 3" {...INK} />
      <path d="M10 23c2 1 4 1 6 0M24 20c-2 1-4 1-6 0" {...GOLD} strokeWidth={1.1} />
      <Snowflake x={33} y={12} r={4} />
      <Snowflake x={40} y={22} r={3} />
      <Snowflake x={33} y={31} r={3} />
      <Snowflake x={24} y={11} r={2.4} />
      <path d="M4 43h42" {...INK} strokeWidth={1.2} />
      <path d="M6 43c6-6 13-6 19 0" {...GOLD} strokeWidth={1.1} />
    </>
  ),
  冬至: () => (
    <>
      <path d="M44 10C36 15 28 24 17 31" {...INK} />
      <path d="M31 21l-2-8M24 27l-7-4" {...INK} strokeWidth={1.2} />
      <Blossom cx={21} cy={33} />
      <Blossom cx={36} cy={17} />
      <circle cx="13" cy="26" r="1.6" {...SEAL} />
      <path d="M6 43h36" {...INK} strokeWidth={1.1} />
    </>
  ),
  小寒: () => (
    <>
      <path d="M6 10h36v10" {...INK} strokeWidth={1.2} />
      <path d="M10 12l2 12 2-12ZM18 12l1.5 17 2-17ZM26 12l2 10 2-10ZM34 12l1.5 14 2-14Z" {...WASH} />
      <path d="M10 12l2 12 2-12M18 12l1.5 17 2-17M26 12l2 10 2-10M34 12l1.5 14 2-14" {...GOLD} />
      <path d="M8 34l6 4-4 5M30 33l4 5-3 4" {...GOLD} strokeWidth={1} />
      <path d="M6 44h36" {...INK} strokeWidth={1.1} />
    </>
  ),
  大寒: () => (
    <>
      <path d="M4 13c6-4 12 0 10 4-2 3-7 2-7-1M6 24c8-4 16 0 14 5-1 4-7 4-8 0" {...INK} strokeWidth={1.1} />
      <path d="M44 44c-1-10-5-16-12-21" {...INK} />
      <path d="M36 29l-6-3M39 25l-4-7M32 23l-1-5" {...INK} strokeWidth={1.2} />
      <circle cx="34" cy="20" r="1.2" {...SEAL} />
      <circle cx="41" cy="16" r="1" {...SEAL} />
      <path d="M6 41h30" {...GOLD} strokeWidth={1} strokeDasharray="3 4" />
    </>
  ),
};

/** The bare drawing, in the 48-unit box, for embedding in another SVG. */
export function SolarTermArt({ term }: { term: SolarTerm }): ReactElement {
  return <>{ART[term]()}</>;
}

export interface SolarTermGlyphProps {
  term: SolarTerm;
  size?: number;
}

/** One term, drawn; the accessible name is the term itself. */
export function SolarTermGlyph({ term, size = 28 }: SolarTermGlyphProps): ReactElement {
  return (
    <svg
      className="st-glyph"
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role="img"
      aria-label={term}
    >
      <title>{term}</title>
      {ART[term]()}
    </svg>
  );
}

export function solarTermGlyphId(term: SolarTerm): string {
  return GLYPH_SPECS[term].id;
}
