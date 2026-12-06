/**
 * Four season marks drawn in one line-art system. They are UI glyphs, not scene
 * assets: the same viewBox, stroke weight and 48-unit grid keep them legible from
 * the top bar down to the 24-term wheel.
 */
import type { ReactElement } from "react";
import type { Season } from "../../simulation/calendar/calendar-types";

export interface SeasonMeta {
  label: string;
  title: string;
  motif: string;
  description: string;
  activities: readonly string[];
}

export const SEASON_META: Record<Season, SeasonMeta> = {
  spring: {
    label: "春",
    title: "春 · 柳芽",
    motif: "柳芽",
    description: "汴河解冻，柳色初新，风里还带着寒意，堤岸已经先绿了一层。",
    activities: ["踏青", "春市", "清明"],
  },
  summer: {
    label: "夏",
    title: "夏 · 荷风",
    motif: "荷风",
    description: "日长水阔，荷风过岸，河房支起凉棚，茶坊与瓜果摊子一直摆到傍晚。",
    activities: ["纳凉", "荷市", "端午"],
  },
  autumn: {
    label: "秋",
    title: "秋 · 桂香",
    motif: "桂香",
    description: "天高气清，桂花落在坊巷里，漕船趁水运货，酒楼挂出新酿的旗子。",
    activities: ["赏桂", "秋社", "中秋"],
  },
  winter: {
    label: "冬",
    title: "冬 · 寒梅",
    motif: "寒梅",
    description: "河面收窄，梅枝探出墙头，炉火与灯火把长街照得比白日更暖。",
    activities: ["围炉", "年市", "元宵"],
  },
};

const COLORS: Record<Season, { ink: string; accent: string; warm: string }> = {
  spring: { ink: "#5d6b44", accent: "#86a064", warm: "#d6a09a" },
  summer: { ink: "#4f7467", accent: "#7c9b6a", warm: "#cda25a" },
  autumn: { ink: "#815b36", accent: "#c4933f", warm: "#a34b35" },
  winter: { ink: "#4c5a68", accent: "#8d9aa4", warm: "#b05b4b" },
};

function SpringGlyph(): ReactElement {
  const c = COLORS.spring;
  return (
    <g fill="none" stroke={c.ink} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
      <path d="M25 41C23.5 32 24.6 24 30 16" />
      <path d="M25 30C18.5 28.5 14.5 24.5 13 19.5C19.2 19.7 23.4 23 25 30Z" fill={c.accent} fillOpacity={0.24} />
      <path d="M26 24C31.8 21.6 34.5 17.5 34.5 12.5C28.8 13.6 25.8 17.4 26 24Z" fill={c.accent} fillOpacity={0.24} />
      <circle cx={17.2} cy={16.8} r={2.1} fill={c.warm} stroke="none" />
      <circle cx={30.8} cy={10.6} r={1.9} fill={c.warm} stroke="none" />
      <path d="M12 41H37" strokeOpacity={0.55} />
    </g>
  );
}

function SummerGlyph(): ReactElement {
  const c = COLORS.summer;
  return (
    <g fill="none" stroke={c.ink} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 38.5C13 36.8 18 36.8 23 38.5C28 40.2 33 40.2 40 38.5" strokeOpacity={0.7} />
      <path d="M19 36.5C17.8 31.8 18.4 27.2 20.2 23" />
      <path d="M10.5 30.2C8.8 25.8 12.2 21.8 17 22.2C18.8 22.4 20 23.4 20.6 25.2C21.4 22.8 23.8 21.6 26.4 22.8C28.4 23.8 29.2 26 28.4 28.2C26.6 30.6 22.8 31.4 19.6 30.8C16.6 30.4 12.6 31.8 10.5 30.2Z" fill={c.accent} fillOpacity={0.22} />
      <path d="M30 21.5C28.8 17.4 30.8 12.8 34.8 11.5C36 15.5 34.6 20 30 21.5Z" fill={c.warm} fillOpacity={0.3} />
      <path d="M31 23.5C34.2 20.4 39 20.6 41.5 24.2C39.2 28 34.4 28.2 31 23.5Z" fill={c.warm} fillOpacity={0.22} />
      <path d="M31.5 25.2C30 29.8 31 33.8 33.2 36.8" />
      <circle cx={34.2} cy={13.2} r={1.6} fill={c.warm} stroke="none" />
    </g>
  );
}

function AutumnGlyph(): ReactElement {
  const c = COLORS.autumn;
  return (
    <g fill="none" stroke={c.ink} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
      <path d="M25 42C25.5 34 24.6 27 21.5 18" />
      <path d="M25 31C30 28 33 23.6 33.5 18" />
      <path d="M24.5 25C18.4 23.8 14.8 20.2 13.4 15.4C19 15.8 22.6 19.2 24.5 25Z" fill={c.accent} fillOpacity={0.22} />
      <path d="M28 22C32.8 19.2 35.2 15.2 35 10.5C30 11.6 27.6 15.6 28 22Z" fill={c.warm} fillOpacity={0.2} />
      {[13.8, 19.4, 29.6].map((x, i) => (
        <g key={x} fill={c.accent} stroke="none">
          <circle cx={x} cy={11 + (i % 2)} r={1.5} />
          <circle cx={x + 2.2} cy={13.5 + (i % 2)} r={1.5} />
          <circle cx={x + 4.2} cy={11.5 + (i % 2)} r={1.5} />
          <circle cx={x + 4.8} cy={14.6 + (i % 2)} r={1.5} />
        </g>
      ))}
      <path d="M11 40H37" strokeOpacity={0.55} />
    </g>
  );
}

function WinterGlyph(): ReactElement {
  const c = COLORS.winter;
  return (
    <g fill="none" stroke={c.ink} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 39C15 35.8 21 33.8 27 34.8C32 35.6 36 33.8 40 30.8" />
      <path d="M22 35.8C23.2 30 22.8 24.6 20.4 18.5" />
      <path d="M24 31C28.4 28 30.8 24.2 31.4 19" />
      {[14.2, 26.8, 34.6].map((x, i) => (
        <g key={x} transform={`translate(${x} ${11 + i * 3.2})`}>
          <circle cx={0} cy={-3.2} r={1.5} fill={c.warm} stroke="none" />
          <circle cx={3} cy={-1} r={1.5} fill={c.warm} stroke="none" />
          <circle cx={2} cy={2.6} r={1.5} fill={c.warm} stroke="none" />
          <circle cx={-2} cy={2.6} r={1.5} fill={c.warm} stroke="none" />
          <circle cx={-3} cy={-1} r={1.5} fill={c.warm} stroke="none" />
          <circle cx={0} cy={0} r={0.9} fill={c.accent} stroke="none" />
        </g>
      ))}
      <path d="M7 20H11M9 18V22M35 36H39M37 34V38M14 7H18M16 5V9" stroke={c.accent} strokeOpacity={0.6} />
    </g>
  );
}

export function SeasonGlyph({ season }: { season: Season }): ReactElement {
  if (season === "spring") return <SpringGlyph />;
  if (season === "summer") return <SummerGlyph />;
  if (season === "autumn") return <AutumnGlyph />;
  return <WinterGlyph />;
}

export interface SeasonIconProps {
  season: Season;
  size?: number;
  className?: string;
  title?: string;
  decorative?: boolean;
}

/** A standalone season mark. Wrap it in a button when it is clickable. */
export function SeasonIcon({
  season,
  size = 20,
  className,
  title,
  decorative = false,
}: SeasonIconProps): ReactElement {
  const meta = SEASON_META[season];
  return (
    <svg
      className={className ? "season-icon " + className : "season-icon"}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role={decorative ? undefined : "img"}
      aria-hidden={decorative ? true : undefined}
      aria-label={decorative ? undefined : title ?? meta.title}
    >
      {!decorative && <title>{title ?? meta.title}</title>}
      <SeasonGlyph season={season} />
    </svg>
  );
}
