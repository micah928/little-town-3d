/**
 * 二十四节气 as a ring: four seasons of six terms each, the running term lit,
 * and the day count inside that term in the middle. Size, term and progress come
 * from the caller — the wheel reads no store and sets no timer.
 */
import type { ReactElement } from "react";
import {
  SEASONS,
  SEASON_LABELS,
  SOLAR_TERMS,
  type Season,
  type SolarTerm,
} from "../../simulation/calendar/calendar-types";
import { SolarTermArt, seasonOfTerm, termOrdinal } from "./solar-term-visuals";
import { SeasonGlyph } from "./season-icons";

const CENTER = 180;
const BAND_INNER = 86;
const BAND_OUTER = 114;
const GLYPH_RADIUS = 132;
const GLYPH_SIZE = 28;
const TERM_LABEL_RADIUS = 170;
const RIM_RADIUS = 158;
const MIN_SIZE = 300;
const MAX_SIZE = 360;

interface Point {
  x: number;
  y: number;
}

function point(radius: number, angleDeg: number): Point {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: CENTER + radius * Math.cos(rad), y: CENTER + radius * Math.sin(rad) };
}

function round(value: number): string {
  return value.toFixed(2);
}

function bandArc(startDeg: number, endDeg: number): string {
  const a = point(BAND_OUTER, startDeg);
  const b = point(BAND_OUTER, endDeg);
  const c = point(BAND_INNER, endDeg);
  const d = point(BAND_INNER, startDeg);
  return (
    "M" + round(a.x) + " " + round(a.y) +
    "A" + BAND_OUTER + " " + BAND_OUTER + " 0 0 1 " + round(b.x) + " " + round(b.y) +
    "L" + round(c.x) + " " + round(c.y) +
    "A" + BAND_INNER + " " + BAND_INNER + " 0 0 0 " + round(d.x) + " " + round(d.y) + "Z"
  );
}

/** 立春 sits at twelve o'clock; each term owns fifteen degrees clockwise. */
const TERM_NODES = SOLAR_TERMS.map((term, index) => {
  const angle = -90 + index * 15 + 7.5;
  const position = point(GLYPH_RADIUS, angle);
  const label = point(TERM_LABEL_RADIUS, angle);
  return { term, index, angle, x: position.x, y: position.y, labelX: label.x, labelY: label.y };
});

const SEASON_ARCS = SEASONS.map((season, index) => {
  const start = -90 + index * 90;
  const label = point((BAND_INNER + BAND_OUTER) / 2, start + 45);
  return { season, start, end: start + 90, path: bandArc(start, start + 90), label };
});

const TICKS = SOLAR_TERMS.map((term, index) => {
  const angle = -90 + index * 15;
  const a = point(BAND_OUTER - 8, angle);
  const b = point(BAND_OUTER, angle);
  return { term, x1: a.x, y1: a.y, x2: b.x, y2: b.y };
});

const SPOKES = SEASONS.map((season, index) => {
  const angle = -90 + index * 90;
  const a = point(BAND_INNER, angle);
  const b = point(BAND_OUTER, angle);
  return { season, x1: a.x, y1: a.y, x2: b.x, y2: b.y };
});

function clampSize(size: number | undefined): number {
  if (size === undefined || !Number.isFinite(size)) return 300;
  return Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(size)));
}

/**
 * Countdown wording from the two numbers the caller already knows: the day inside
 * the running term (0 = the day it opens) and the real days left until the next
 * one. The wheel re-derives no date and holds no term length, so a 14-day or a
 * 16-day term reads its own truth. Missing either number means no claim.
 */
function countdownText(
  daysIntoTerm: number | undefined,
  daysToNextTerm: number | undefined,
): string | null {
  if (daysIntoTerm === undefined || daysToNextTerm === undefined) return null;
  if (!Number.isFinite(daysIntoTerm) || !Number.isFinite(daysToNextTerm)) return null;
  if (Math.max(0, Math.floor(daysIntoTerm)) === 0) return "今日交节";
  return "距下一气 " + Math.max(1, Math.round(daysToNextTerm)) + " 日";
}

/** 年度进度环贴在盘心圆盘内缘，半径留出中央四季纹样的位置。 */
const YEAR_RING_RADIUS = 72;
const YEAR_RING_CIRCUMFERENCE = 2 * Math.PI * YEAR_RING_RADIUS;

/**
 * 年度进度：只把调用方已经给出的两个数读成年内比例（第几个节气 + 节气内第几天），
 * 不另算日期。误差只来自调用方给的节气长度，因此 14 日或 16 日的节气各说各的真话。
 */
function annualProgress(
  currentTerm: SolarTerm | undefined,
  daysIntoTerm: number | undefined,
  daysToNextTerm: number | undefined,
): number | null {
  if (!currentTerm || daysIntoTerm === undefined || daysToNextTerm === undefined) return null;
  if (!Number.isFinite(daysIntoTerm) || !Number.isFinite(daysToNextTerm)) return null;
  const elapsed = Math.max(0, Math.floor(daysIntoTerm));
  const span = Math.max(1, elapsed + Math.max(1, Math.round(daysToNextTerm)));
  const throughTerm = Math.min(1, elapsed / span);
  return Math.min(1, Math.max(0, (termOrdinal(currentTerm) - 1 + throughTerm) / 24));
}

export interface SolarTermWheelProps {
  /** The term spanning today; omit for a plain ring. */
  currentTerm?: SolarTerm;
  /** Defaults to the season of `currentTerm`. */
  season?: Season;
  /** Days elapsed inside the term, 0 on the day it opens — this alone reads 今日交节. */
  daysIntoTerm?: number;
  /** Real days left until the next term opens, floored at 1; omit and no countdown is claimed. */
  daysToNextTerm?: number;
  /** Edge length in CSS pixels, clamped to 300 … 360; defaults to 300. */
  size?: number;
  /** Optional because the wheel is also used as a plain decorative ring. */
  onSeasonClick?: () => void;
  /** The term whose phenology card the shell has open; drawn brighter than the running one. */
  selectedTerm?: SolarTerm | null;
  /** Called when a term glyph is clicked or Enter/Space is pressed on it. */
  onTermSelect?: (term: SolarTerm) => void;
}

export function SolarTermWheel({
  currentTerm,
  season,
  daysIntoTerm,
  daysToNextTerm,
  size,
  onSeasonClick,
  selectedTerm,
  onTermSelect,
}: SolarTermWheelProps): ReactElement {
  const edge = clampSize(size);
  const activeSeason = season ?? (currentTerm ? seasonOfTerm(currentTerm) : undefined);
  const countdown = countdownText(daysIntoTerm, daysToNextTerm);
  const annual = annualProgress(currentTerm, daysIntoTerm, daysToNextTerm);
  const annualPercent = annual === null ? null : Math.round(annual * 100);
  const label =
    (currentTerm
      ? "二十四节气 · 当前 " + currentTerm
      : "二十四节气" + (activeSeason ? " · " + SEASON_LABELS[activeSeason] : "")) +
    (annualPercent === null ? "" : " · 年度 " + annualPercent + "%");
  const seasonChars = activeSeason ? SEASON_LABELS[activeSeason] : "四季";

  return (
    <div className="st-wheel" style={{ width: edge }}>
      <svg
        className="st-wheel__svg"
        viewBox="0 0 360 360"
        role="img"
        aria-label={label}
      >
        <title>{label}</title>
        <circle cx={CENTER} cy={CENTER} r={RIM_RADIUS} className="st-wheel__rim" />
        {annual === null ? null : (
          <>
            <circle
              cx={CENTER}
              cy={CENTER}
              r={YEAR_RING_RADIUS}
              className="st-wheel__year-track"
              fill="none"
              stroke="var(--rule-strong, rgba(104, 80, 44, 0.46))"
              strokeWidth={3}
            />
            <circle
              cx={CENTER}
              cy={CENTER}
              r={YEAR_RING_RADIUS}
              className="st-wheel__year-fill"
              fill="none"
              stroke="var(--st-seal, #9e3b32)"
              strokeWidth={3}
              strokeLinecap="round"
              strokeDasharray={
                YEAR_RING_CIRCUMFERENCE * annual +
                " " +
                (YEAR_RING_CIRCUMFERENCE * (1 - annual) + 1)
              }
              transform={"rotate(-90 " + CENTER + " " + CENTER + ")"}
            />
          </>
        )}
        {SEASON_ARCS.map((arc) => (
          <path
            key={arc.season}
            d={arc.path}
            className={
              "st-wheel__season st-wheel__season--" + arc.season +
              (arc.season === activeSeason ? " is-current" : "")
            }
            role={onSeasonClick ? "button" : undefined}
            tabIndex={onSeasonClick ? 0 : undefined}
            aria-label={onSeasonClick ? "展开" + SEASON_LABELS[arc.season] + "季详情" : undefined}
            onClick={onSeasonClick}
            onKeyDown={onSeasonClick ? (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onSeasonClick();
              }
            } : undefined}
            style={onSeasonClick ? { cursor: "pointer" } : undefined}
          />
        ))}
        {SEASON_ARCS.map((arc) => (
          <g key={"season-mark-" + arc.season} pointerEvents="none" aria-hidden="true">
            <g transform={"translate(" + round(arc.label.x - 7) + " " + round(arc.label.y - 19) + ") scale(0.3)"}>
              <SeasonGlyph season={arc.season} />
            </g>
            <text
              x={arc.label.x}
              y={arc.label.y + 6}
              className={
                "st-wheel__season-label" + (arc.season === activeSeason ? " is-current" : "")
              }
              textAnchor="middle"
              dominantBaseline="central"
              fill="var(--st-ink, #2f2a24)"
              fontSize={14}
            >
              {SEASON_LABELS[arc.season]}
            </text>
          </g>
        ))}
        {SPOKES.map((spoke) => (
          <line
            key={"spoke-" + spoke.season}
            x1={spoke.x1}
            y1={spoke.y1}
            x2={spoke.x2}
            y2={spoke.y2}
            className="st-wheel__spoke"
          />
        ))}
        {TICKS.map((tick) => (
          <line
            key={"tick-" + tick.term}
            x1={tick.x1}
            y1={tick.y1}
            x2={tick.x2}
            y2={tick.y2}
            className="st-wheel__tick"
          />
        ))}
        {TERM_NODES.map((node) => {
          const active = node.term === currentTerm;
          const selected = selectedTerm !== undefined && selectedTerm !== null && node.term === selectedTerm;
          return (
            <g
              key={node.term}
              className={
                "st-wheel__term" +
                (active ? " is-current" : "") +
                (selected ? " is-selected" : "")
              }
              data-st-term={node.term}
              role={onTermSelect ? "button" : undefined}
              tabIndex={onTermSelect ? 0 : undefined}
              aria-pressed={onTermSelect ? selected : undefined}
              aria-label={
                onTermSelect
                  ? node.term +
                    " · 第 " +
                    (node.index + 1) +
                    " 个节气 · " +
                    SEASON_LABELS[seasonOfTerm(node.term)]
                  : undefined
              }
              onClick={onTermSelect ? () => onTermSelect(node.term) : undefined}
              onKeyDown={
                onTermSelect
                  ? (event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onTermSelect(node.term);
                      }
                    }
                  : undefined
              }
              style={onTermSelect ? { cursor: "pointer" } : undefined}
            >
              <title>
                {node.term +
                  " · 第 " +
                  (node.index + 1) +
                  " 个节气 · " +
                  SEASON_LABELS[seasonOfTerm(node.term)]}
              </title>
              {active && (
                <circle
                  cx={node.x}
                  cy={node.y}
                  r={GLYPH_SIZE / 2 + 4}
                  className="st-wheel__halo"
                />
              )}
              {selected && (
                <circle
                  cx={node.x}
                  cy={node.y}
                  r={GLYPH_SIZE / 2 + 7}
                  className="st-wheel__select"
                />
              )}
              <g
                transform={
                  "translate(" + round(node.x - GLYPH_SIZE / 2) + " " +
                  round(node.y - GLYPH_SIZE / 2) + ") scale(" + GLYPH_SIZE / 48 + ")"
                }
              >
                <SolarTermArt term={node.term} />
              </g>
              <text
                x={node.labelX}
                y={node.labelY}
                className="st-wheel__term-label"
                textAnchor="middle"
                dominantBaseline="central"
                fill="var(--st-ink, #2f2a24)"
                fontSize={16}
              >
                {node.term}
              </text>
            </g>
          );
        })}
        <circle cx={CENTER} cy={CENTER} r={82} className="st-wheel__disc" />
        <g
          transform={"translate(" + (CENTER - 12) + " " + (CENTER - 58) + ") scale(0.5)"}
          pointerEvents="none"
          aria-hidden="true"
          className="st-wheel__season-mark"
        >
          <SeasonGlyph season={activeSeason ?? "spring"} />
        </g>
        <text
          x={CENTER}
          y={CENTER + 8}
          textAnchor="middle"
          className="st-wheel__term-name"
          fill="var(--st-ink, #2f2a24)"
          fontSize={currentTerm ? 30 : 22}
        >
          {currentTerm ?? "二十四节气"}
        </text>
        <text
          x={CENTER}
          y={CENTER + 33}
          textAnchor="middle"
          className="st-wheel__meta"
          fill="var(--st-ink, #2f2a24)"
          fontSize={14}
        >
          {(currentTerm
            ? seasonChars + " · 第 " + termOrdinal(currentTerm) + " / 24"
            : seasonChars + " · 四时各六") +
            (annualPercent === null ? "" : " · 年度 " + annualPercent + "%")}
        </text>
        {countdown && (
          <text
            x={CENTER}
            y={CENTER + 57}
            textAnchor="middle"
            className="st-wheel__countdown"
            fill="var(--st-ink, #2f2a24)"
            fontSize={14}
          >
            {countdown}
          </text>
        )}
        <circle cx={CENTER} cy={CENTER + 76} r={2} className="st-wheel__seal" />
      </svg>
    </div>
  );
}
