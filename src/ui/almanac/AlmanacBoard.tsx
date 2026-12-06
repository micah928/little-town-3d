/**
 * 汴京历书 — the folded double reading under the scene.
 *
 * Upper row is bare transparency: the watch in its double name with the exact
 * minute beside it, its ink-line glyph, sunrise and sunset told in watch words,
 * then the weather; under that line, the twelve-watch axis with its cursor and
 * the two sun marks. Lower row is a whisper of paper: the Gregorian day, the
 * lunar day and the running term, which opens a detail card.
 *
 * The board eats props only — no store, no calendar arithmetic. Every date, the
 * lunar refusal, the term and the sun times are read off `AlmanacSnapshot`; the
 * only numbers added here are the degree rounding, the days left in a term and
 * the clock digits, all taken from fields the snapshot already carries.
 */
import { useCallback, useEffect, useState, type ReactElement } from "react";
import type { SolarTerm } from "../../simulation/calendar/calendar-types";
import type { AlmanacSnapshot, LunarDate } from "../../simulation/almanac/almanac-types";
import { dayNumber } from "../../simulation/almanac/gregorian";
import { formatMinuteOfDay, momentLabelOf, shichenForMinute } from "../time/shichen";
import { ShichenGlyph } from "../time/ShichenBadge";
import { SolarTermGlyph } from "../calendar/solar-term-visuals";
import { shichenFullName } from "./shichen-alias";
import { AlmanacWeatherChip, type AlmanacWeatherReading } from "./AlmanacWeatherChip";
import { ShichenAxis } from "./ShichenAxis";
import { TermDetailCard } from "./TermDetailCard";
import "../../styles/stage9-board.css";

const WEEKDAY_LABELS = ["日", "一", "二", "三", "四", "五", "六"] as const;

export interface AlmanacBoardProps {
  almanac: AlmanacSnapshot;
  weather: AlmanacWeatherReading;
  minuteOfDay: number;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  onTermSelect?: (term: SolarTerm) => void;
  /**
   * Asks the shell to move the clock — the axis scrubs with it, and without it the
   * axis stays a read-only track.
   */
  onSeekMinute?: (minuteOfDay: number) => void;
}

/** 「1101年2月4日 星期日」 — the snapshot's own weekday, never a recalculation. */
export function formatGregorian(almanac: AlmanacSnapshot): string {
  const { year, month, day } = almanac.date;
  return `${year}年${month}月${day}日 星期${WEEKDAY_LABELS[almanac.weekday]}`;
}

/** 「三月初七」, or the snapshot's own refusal reason, verbatim. */
export function formatLunar(lunar: LunarDate): string {
  return lunar.available ? `${lunar.monthLabel}${lunar.dayLabel}` : lunar.reason;
}

/**
 * Days left in the running term — both dates already come with the snapshot, so
 * this is a subtraction on the almanac's own civil day number, not calendar
 * theory. Floored at one day: a term that starts today still reads 距… 1 日.
 */
export function daysUntilNextTerm(almanac: AlmanacSnapshot): number {
  const left = dayNumber(almanac.nextTerm.date) - dayNumber(almanac.date);
  return Math.max(1, left);
}

export interface AlmanacBoardViewProps extends AlmanacBoardProps {
  /** The term whose card is open, if any. */
  openTerm: SolarTerm | null;
  onTermClose: () => void;
}

/**
 * The board's whole output, without state: the public component below only
 * adds which term is open. Kept hook-free so the rendered tree can be read in a
 * plain Node test.
 */
export function AlmanacBoardView(props: AlmanacBoardViewProps): ReactElement {
  const {
    almanac,
    weather,
    minuteOfDay,
    collapsed = false,
    onToggleCollapsed,
    onTermSelect,
    onSeekMinute,
    openTerm,
    onTermClose,
  } = props;
  const watch = shichenForMinute(minuteOfDay);
  const watchName = shichenFullName(minuteOfDay);
  const fold = onToggleCollapsed;

  return (
    <section
      className={collapsed ? "alm-board alm-board--collapsed" : "alm-board"}
      aria-label="汴京历书"
    >
      <div className="alm-board__watch">
        {collapsed ? (
          fold ? (
            <button
              type="button"
              className="alm-board__label alm-board__label--fold"
              title="展开历书"
              onClick={fold}
            >
              {watchName}
            </button>
          ) : (
            <span className="alm-board__label">{watchName}</span>
          )
        ) : (
          <>
            <div className="alm-board__watch-line">
              <span className="alm-board__glyph">
                <ShichenGlyph id={watch.definition.glyph} size={26} />
              </span>
              <span className="alm-board__label" title={watch.title}>
                {watchName}
              </span>
              {" "}
              <span className="alm-board__clock" title={`${watch.clockLabel} · 时刻`}>
                {formatMinuteOfDay(minuteOfDay)}
              </span>
              <span className="alm-board__dot" aria-hidden="true">
                ·
              </span>
              <span className="alm-board__moment">{`日出 ${momentLabelOf(almanac.sun.sunrise)}`}</span>
              <span className="alm-board__dot" aria-hidden="true">
                ·
              </span>
              <span className="alm-board__moment">{`日落 ${momentLabelOf(almanac.sun.sunset)}`}</span>
              <span className="alm-board__dot" aria-hidden="true">
                ·
              </span>
              <AlmanacWeatherChip {...weather} />
              {fold ? (
                <button
                  type="button"
                  className="alm-board__fold"
                  title="收起历书"
                  aria-label="收起历书"
                  aria-expanded="true"
                  onClick={fold}
                />
              ) : null}
            </div>
            <ShichenAxis
              minuteOfDay={minuteOfDay}
              sunriseMinute={almanac.sun.sunrise}
              sunsetMinute={almanac.sun.sunset}
              onSeekMinute={onSeekMinute}
            />
          </>
        )}
      </div>
      {collapsed ? null : (
        <div className="alm-board__paper">
          <span className="alm-board__date">{formatGregorian(almanac)}</span>
          <span className="alm-board__dot" aria-hidden="true">
            ·
          </span>
          <span
            className={
              almanac.lunar.available
                ? "alm-board__lunar"
                : "alm-board__lunar alm-board__lunar--unavailable"
            }
          >
            {formatLunar(almanac.lunar)}
          </span>
          <span className="alm-board__dot" aria-hidden="true">
            ·
          </span>
          <button
            type="button"
            className="alm-board__term"
            data-alm-term={almanac.term}
            aria-expanded={openTerm === almanac.term}
            title={`${almanac.term} · 第 ${almanac.daysIntoTerm + 1} 日`}
            onClick={() => onTermSelect?.(almanac.term)}
          >
            <SolarTermGlyph term={almanac.term} size={16} />
            <span className="alm-board__term-name">{almanac.term}</span>
          </button>
        </div>
      )}
      {collapsed || openTerm === null ? null : (
        <TermDetailCard
          term={openTerm}
          nextTerm={almanac.nextTerm.term}
          daysToNextTerm={daysUntilNextTerm(almanac)}
          onClose={onTermClose}
        />
      )}
    </section>
  );
}

/**
 * The board. Owns one thing only — which term's card is open — and tells the
 * shell through `onTermSelect` before opening it. Escape and the backdrop close
 * it; the listener exists only while a card is open.
 */
export function AlmanacBoard(props: AlmanacBoardProps): ReactElement {
  const { onTermSelect } = props;
  const [openTerm, setOpenTerm] = useState<SolarTerm | null>(null);

  const onTermClose = useCallback((): void => {
    setOpenTerm(null);
  }, []);

  const selectTerm = useCallback(
    (term: SolarTerm): void => {
      setOpenTerm(term);
      onTermSelect?.(term);
    },
    [onTermSelect],
  );

  useEffect(() => {
    if (openTerm === null) return undefined;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setOpenTerm(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return (): void => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [openTerm]);

  return (
    <AlmanacBoardView
      {...props}
      openTerm={openTerm}
      onTermSelect={selectTerm}
      onTermClose={onTermClose}
    />
  );
}