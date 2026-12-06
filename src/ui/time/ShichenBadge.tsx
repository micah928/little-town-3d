/**
 * The ink-line glyphs of the twelve watches, plus the badge that names the
 * current one. Each glyph is its own drawing — a shared circle with a different
 * label would defeat the point.
 */
import type { ReactElement } from "react";
import { shichenForMinute, type ShichenGlyphId } from "./shichen";

const INK = {
  fill: "none",
  stroke: "var(--sh-ink, #2f2a24)",
  strokeWidth: 1.7,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

const GOLD = {
  fill: "none",
  stroke: "var(--sh-gold, #b0863f)",
  strokeWidth: 1.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

const WASH = { fill: "var(--sh-wash, rgba(176, 134, 63, 0.16))", stroke: "none" } as const;
const SEAL = { fill: "var(--sh-seal, #9e3b32)", stroke: "none" } as const;

const ART: Record<ShichenGlyphId, () => ReactElement> = {
  "moon-stars": () => (
    <>
      <path d="M29 8a15 15 0 1 0 11 25A17.5 17.5 0 0 1 29 8Z" {...WASH} />
      <path d="M29 8a15 15 0 1 0 11 25A17.5 17.5 0 0 1 29 8Z" {...GOLD} />
      <path d="M11 15v5M8.5 17.5h5" {...INK} />
      <path d="M40 13v4M38 15h4" {...INK} />
      <circle cx="13" cy="29" r="1.4" {...SEAL} />
      <path d="M6 40h36" {...INK} strokeWidth={1.2} />
    </>
  ),
  "rooster-crow": () => (
    <>
      <path d="M15 35c-1-7 4-13 11-14 5-1 9 2 9 6 0 5-4 8-10 8Z" {...WASH} />
      <path d="M15 35c-1-7 4-13 11-14 5-1 9 2 9 6 0 5-4 8-10 8Z" {...INK} />
      <path d="M25 21l2-6 2.5 4.5L32 15l1 5.5" {...GOLD} />
      <path d="M35 27l7 2-7 2.2" {...INK} />
      <circle cx="31" cy="26" r="1.1" {...SEAL} />
      <path d="M14 35c-4 0-6-2-7-5M41 18c3-2 4-5 3-8" {...GOLD} />
      <path d="M42 34q-4-3-8-2" {...INK} strokeWidth={1.2} />
    </>
  ),
  "distant-ridges": () => (
    <>
      <path d="M4 37l11-15 6 8 5-5 8 12Z" {...INK} />
      <path d="M21 37l9-11 6 6 8 5" {...GOLD} />
      <path d="M31 17a4.5 4.5 0 0 1 4.5 4.5" {...INK} strokeWidth={1.2} />
      <path d="M33 11v4M37.5 13.5l-3 1" {...GOLD} strokeWidth={1.2} />
      <path d="M9 22c2-2 4-2 6 0M14 18c1.5-1.5 3-1.5 4.5 0" {...INK} strokeWidth={1.1} />
      <path d="M4 40h40" {...INK} strokeWidth={1.2} />
    </>
  ),
  "first-sun": () => (
    <>
      <path d="M14 31a10 10 0 0 1 20 0Z" {...WASH} />
      <path d="M14 31a10 10 0 0 1 20 0" {...GOLD} strokeWidth={1.8} />
      <path d="M24 14v5M13 20l3.5 3.5M35 20l-3.5 3.5M9 31h4M35 31h4" {...GOLD} strokeWidth={1.4} />
      <path d="M6 31h36" {...INK} />
      <path d="M12 37h12M24 41h12" {...INK} strokeWidth={1.1} />
    </>
  ),
  "cooking-smoke": () => (
    <>
      <path d="M9 25l15-11 15 11" {...INK} />
      <path d="M14 25v13h20V25" {...INK} />
      <path d="M32 21v-6h5v9" {...INK} />
      <path d="M34 11c3-2 0-4 3-6M30 9c2-2 0-3 2-5" {...GOLD} />
      <path d="M19 38v-7h10v7" {...GOLD} strokeWidth={1.2} />
      <circle cx="24" cy="34" r="1.2" {...SEAL} />
    </>
  ),
  "sundial-shadow": () => (
    <>
      <path d="M7 36h34" {...INK} />
      <path d="M24 36V15" {...INK} />
      <path d="M12 36a12 12 0 0 1 24 0" {...GOLD} strokeWidth={1.4} />
      <path d="M24 36l8-2" {...GOLD} strokeWidth={1.6} />
      <path d="M32 8l3 3-3 3" {...INK} strokeWidth={1.3} />
      <path d="M14 31l2-1M20 27.5l2.5-.4M30 27.5l-2.5-.4M36 31l-2-1" {...INK} strokeWidth={1.1} />
    </>
  ),
  "high-sun": () => (
    <>
      <circle cx="24" cy="18" r="7" {...WASH} />
      <circle cx="24" cy="18" r="7" {...GOLD} strokeWidth={1.7} />
      <path d="M24 6v4M24 26v4M12 18h4M32 18h4M15.5 9.5l3 3M32.5 9.5l-3 3M15.5 26.5l3-3M32.5 26.5l-3-3" {...GOLD} strokeWidth={1.3} />
      <path d="M6 33h36" {...INK} />
      <path d="M24 33v4" {...INK} strokeWidth={1.2} />
      <circle cx="24" cy="38.5" r="1.2" {...SEAL} />
      <path d="M10 38h4M34 38h4" {...INK} strokeWidth={1} />
    </>
  ),
  "slanting-sun": () => (
    <>
      <circle cx="33" cy="20" r="6" {...WASH} />
      <circle cx="33" cy="20" r="6" {...GOLD} strokeWidth={1.7} />
      <path d="M33 9v3M33 28v3M22 20h3M41 20h3M25.5 12.5l2 2M40.5 12.5l-2 2" {...GOLD} strokeWidth={1.2} />
      <path d="M6 34h36" {...INK} />
      <path d="M17 34V19" {...INK} />
      <path d="M17 34H5" {...GOLD} strokeWidth={1.8} />
      <path d="M8 31l-3 3 3 3" {...INK} strokeWidth={1.2} />
    </>
  ),
  "evening-glow": () => (
    <>
      <path d="M13 31a11 11 0 0 1 22 0Z" {...WASH} />
      <path d="M13 31a11 11 0 0 1 22 0" {...GOLD} strokeWidth={1.8} />
      <path d="M6 31h36" {...INK} />
      <path d="M4 36h40M8 40h32" {...GOLD} strokeWidth={1.2} />
      <path d="M9 24c4-3 8-3 11 0-3 2-7 2-11 0ZM29 20c3-2 6-2 8 0-2 2-5 2-8 0Z" {...INK} strokeWidth={1.3} />
    </>
  ),
  "setting-sun": () => (
    <>
      <path d="M13 27a11 11 0 0 1 22 0Z" {...WASH} />
      <path d="M13 27a11 11 0 0 1 22 0" {...GOLD} strokeWidth={1.8} />
      <path d="M5 27h38" {...INK} />
      <path d="M5 33h8M17 33h6M27 33h4M35 33h8M8 38h5M18 38h8M31 38h3M39 38h4M12 43h6M28 43h7" {...GOLD} strokeWidth={1.2} />
      <path d="M24 31v9" {...GOLD} strokeWidth={1} strokeDasharray="2 3" />
    </>
  ),
  "moon-shadow": () => (
    <>
      <path d="M22 8a11 11 0 1 0 8 19A13 13 0 0 1 22 8Z" {...WASH} />
      <path d="M22 8a11 11 0 1 0 8 19A13 13 0 0 1 22 8Z" {...GOLD} />
      <path d="M36 14v3M34.5 15.5h3" {...INK} strokeWidth={1.1} />
      <path d="M5 32h38" {...INK} />
      <path d="M22 32v9M17 41h10" {...GOLD} strokeWidth={1.1} strokeDasharray="2 3" />
      <path d="M30 35c3-4 7-4 10 0" {...INK} strokeWidth={1.3} />
      <circle cx="12" cy="27" r="1.2" {...SEAL} />
    </>
  ),
  "night-lamp": () => (
    <>
      <path d="M17 29h14l-2 9H19Z" {...WASH} />
      <path d="M17 29h14l-2 9H19Z" {...INK} />
      <path d="M15 29h18M19 38h10" {...INK} />
      <path d="M24 14c3 3 3 6 0 8-3-2-3-5 0-8Z" {...SEAL} />
      <path d="M24 22v7" {...GOLD} strokeWidth={1.4} />
      <path d="M17 16a8 8 0 0 0-3 7M31 16a8 8 0 0 1 3 7" {...GOLD} strokeWidth={1.2} />
      <path d="M8 41h32" {...INK} strokeWidth={1.2} />
    </>
  ),
};

export function ShichenGlyph({ id, size = 24 }: { id: ShichenGlyphId; size?: number }): ReactElement {
  return (
    <svg
      className="sh-glyph"
      width={size}
      height={size}
      viewBox="0 0 48 48"
      aria-hidden="true"
      focusable="false"
    >
      {ART[id]()}
    </svg>
  );
}

export interface ShichenBadgeProps {
  minuteOfDay: number;
  compact?: boolean;
}

/** One watch, drawn: glyph, name, half and progress, with the clock as an aid. */
export function ShichenBadge({ minuteOfDay, compact = false }: ShichenBadgeProps): ReactElement {
  const state = shichenForMinute(minuteOfDay);
  return (
    <div
      className={compact ? "sh-badge sh-badge--compact" : "sh-badge"}
      title={state.title}
      aria-label={state.title}
    >
      <span className="sh-badge__glyph">
        <ShichenGlyph id={state.definition.glyph} size={compact ? 26 : 40} />
      </span>
      <span className="sh-badge__body">
        <span className="sh-badge__line">
          <b>{state.definition.label}</b>
          <em>{state.definition.name}</em>
          <i>
            {state.quarterLabel} · {state.progressPercent}%
          </i>
        </span>
        <span className="sh-badge__aid">刻漏 · 十五分一刻</span>
      </span>
    </div>
  );
}
