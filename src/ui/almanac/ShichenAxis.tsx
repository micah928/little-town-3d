/**
 * 十二时辰进度轴 — the twelve watches drawn as one continuous track.
 *
 * The track opens where 子时 opens (its own `startMinute` in `shichen.ts`, never an
 * assumed 23:00) and runs one full day in watch order, so every segment boundary
 * is `SHICHEN[index].startMinute` and the cursor sits at the running watch's
 * fraction of the day — the same arithmetic `shichenForMinute` answers with. 子时
 * therefore straddles the two ends of the track instead of hiding inside the night.
 *
 * It is the board's only pointer surface: press and drag to scrub, release without
 * travelling to snap onto the watch under the pointer, ← / → for one 刻. The
 * reading itself — double name plus HH:MM — stays in the text line above, so the
 * board still tells the exact minute when a narrow screen hides the axis.
 *
 * No state, no store, no ref: drag bookkeeping rides on the node's own dataset,
 * which keeps this component callable outside a render and testable in plain Node.
 */
import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  ReactElement,
} from "react";
import { MINUTES_PER_DAY } from "../../simulation/clock/clock-types";
import {
  MINUTES_PER_QUARTER,
  MINUTES_PER_SHICHEN,
  SHICHEN,
  formatMinuteOfDay,
  momentLabelOf,
  normalizeMinuteOfDay,
  shichenForMinute,
  shichenIndexOf,
} from "../time/shichen";
import { shichenAliasOf } from "./shichen-alias";

/** The left edge of the track is 子时's own opening minute, read off the table. */
export const AXIS_ANCHOR_MINUTE = SHICHEN[0].startMinute;

/** A press that travels no further than this stays a click, not a drag. */
const CLICK_SLOP_PX = 3;

/** Where a real minute sits on the watch-order track, [0, 1440). */
export function axisOffsetOf(minuteOfDay: number): number {
  const minute = normalizeMinuteOfDay(minuteOfDay);
  return (minute - AXIS_ANCHOR_MINUTE + MINUTES_PER_DAY) % MINUTES_PER_DAY;
}

/** The inverse of `axisOffsetOf`: the real minute of day at a track offset. */
export function minuteForOffset(offset: number): number {
  const whole = Number.isFinite(offset) ? Math.floor(offset) : 0;
  return normalizeMinuteOfDay(AXIS_ANCHOR_MINUTE + whole);
}

/** Share of the track a real minute occupies, [0, 1). */
export function axisFractionOf(minuteOfDay: number): number {
  return axisOffsetOf(minuteOfDay) / MINUTES_PER_DAY;
}

/** A pointer's share of the track turned into a whole minute of day. */
export function minuteForFraction(fraction: number): number {
  const share = Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0;
  // a pointer on the far right edge belongs to the last minute, not the next day; the
  // epsilon absorbs the rounding of the fraction itself, so a cursor placed on minute M
  // reads back M instead of M - 1
  const offset = Math.min(MINUTES_PER_DAY - 1, Math.floor(share * MINUTES_PER_DAY + 1e-9));
  return minuteForOffset(offset);
}

/** The watch that opens a segment — 子 at 0 … 亥 at 11. */
export function segmentStartMinute(index: number): number {
  const safe = Number.isFinite(index) ? Math.min(SHICHEN.length - 1, Math.max(0, Math.floor(index))) : 0;
  return SHICHEN[safe].startMinute;
}

/** Which of the twelve segments a real minute falls in — `shichen.ts` owns it. */
export function segmentIndexForMinute(minuteOfDay: number): number {
  return shichenIndexOf(minuteOfDay);
}

/** A track share as the CSS length the rail places its marks with. */
export function percentOf(fraction: number): string {
  return `${(fraction * 100).toFixed(3)}%`;
}

/** The pointer's share of the track, clamped to the rail it was measured on. */
function shareAt(node: HTMLElement, clientX: number): number {
  const rect = node.getBoundingClientRect();
  if (!(rect.width > 0)) return 0;
  return (clientX - rect.left) / rect.width;
}

export interface ShichenAxisProps {
  /** The running minute of day, as the shell publishes it. */
  minuteOfDay: number;
  /** Sunrise in minutes of day, straight off the almanac snapshot. */
  sunriseMinute: number;
  /** Sunset in minutes of day, straight off the almanac snapshot. */
  sunsetMinute: number;
  /** Asks the shell to move the clock; without it the axis is a read-only track. */
  onSeekMinute?: (minuteOfDay: number) => void;
}

export function ShichenAxis(props: ShichenAxisProps): ReactElement {
  const { minuteOfDay, sunriseMinute, sunsetMinute, onSeekMinute } = props;
  const minute = normalizeMinuteOfDay(minuteOfDay);
  const state = shichenForMinute(minute);
  const seek = onSeekMinute;

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (seek === undefined) return;
    const node = event.currentTarget;
    node.dataset.axisDownX = String(event.clientX);
    node.dataset.axisDragging = "0";
    node.setPointerCapture?.(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (seek === undefined) return;
    const node = event.currentTarget;
    const downX = Number(node.dataset.axisDownX);
    if (!Number.isFinite(downX)) return;
    if (node.dataset.axisDragging !== "1") {
      if (Math.abs(event.clientX - downX) <= CLICK_SLOP_PX) return;
      node.dataset.axisDragging = "1";
    }
    seek(minuteForFraction(shareAt(node, event.clientX)));
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const node = event.currentTarget;
    const downX = Number(node.dataset.axisDownX);
    const dragged = node.dataset.axisDragging === "1";
    delete node.dataset.axisDownX;
    delete node.dataset.axisDragging;
    if (node.hasPointerCapture?.(event.pointerId)) node.releasePointerCapture?.(event.pointerId);
    if (seek === undefined || dragged || !Number.isFinite(downX)) return;
    // a press that never travelled is a click: it means "jump to this watch"
    seek(segmentStartMinute(segmentIndexForMinute(minuteForFraction(shareAt(node, event.clientX)))));
  };

  const onPointerCancel = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const node = event.currentTarget;
    delete node.dataset.axisDownX;
    delete node.dataset.axisDragging;
    if (node.hasPointerCapture?.(event.pointerId)) node.releasePointerCapture?.(event.pointerId);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (seek === undefined) return;
    const step =
      event.key === "ArrowRight"
        ? MINUTES_PER_QUARTER
        : event.key === "ArrowLeft"
          ? -MINUTES_PER_QUARTER
          : 0;
    if (step === 0) return;
    event.preventDefault();
    seek(normalizeMinuteOfDay(minute + step));
  };

  // one segment is one watch interval of the day, taken from the table
  const segmentWidth = MINUTES_PER_SHICHEN / MINUTES_PER_DAY;

  return (
    <div
      className="alm-axis"
      role="slider"
      tabIndex={seek === undefined ? -1 : 0}
      aria-label="十二时辰进度轴"
      aria-valuemin={0}
      aria-valuemax={MINUTES_PER_DAY - 1}
      aria-valuenow={minute}
      aria-valuetext={`${state.definition.label} ${shichenAliasOf(state.definition.id).alias} ${formatMinuteOfDay(minute)}`}
      aria-readonly={seek === undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onKeyDown={onKeyDown}
    >
      <div className="alm-axis__rail">
        {SHICHEN.map((definition, index) => {
          const current = definition.id === state.definition.id;
          return (
            <span
              key={definition.id}
              className={current ? "alm-axis__seg is-current" : "alm-axis__seg"}
              style={{ left: percentOf(index * segmentWidth), width: percentOf(segmentWidth) }}
              data-axis-segment={definition.id}
              data-axis-branch={definition.branch}
              data-axis-start={definition.startMinute}
              data-axis-current={current ? "true" : undefined}
              title={`${definition.label} · ${definition.name}`}
            >
              {/* the slider announces branch and minute through aria-valuetext */}
              <span className="alm-axis__branch" aria-hidden="true">
                {definition.branch}
              </span>
            </span>
          );
        })}
        <span
          className="alm-axis__sun alm-axis__sun--rise"
          style={{ left: percentOf(axisFractionOf(sunriseMinute)) }}
          title={`日出 ${momentLabelOf(sunriseMinute)}`}
          aria-hidden="true"
        />
        <span
          className="alm-axis__sun alm-axis__sun--set"
          style={{ left: percentOf(axisFractionOf(sunsetMinute)) }}
          title={`日落 ${momentLabelOf(sunsetMinute)}`}
          aria-hidden="true"
        />
        <span
          className="alm-axis__cursor"
          style={{ left: percentOf(axisFractionOf(minute)) }}
          aria-hidden="true"
        />
      </div>
    </div>
  );
}
