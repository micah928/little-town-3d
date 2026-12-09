/**
 * 十二时辰轴：一条可拖动的窄轨。
 *
 * 轴锚点与「像素 ↔ 时刻」的换算借 ui/almanac/ShichenAxis 的纯函数，
 * 于是日出日落标记与游标落在同一套换算上，不会各算一份。
 * 拖动时只写 DOM（游标 left），预览读数经 rAF + 80 ms 节流上抛；
 * 松手才提交一次 onSeek —— 每帧 setState 会让整条看板重渲染并拖慢模拟帧率。
 */
import { useCallback, useEffect, useRef } from "react";
import type {
  CSSProperties,
  KeyboardEvent,
  PointerEvent as ReactPointerEvent,
  ReactElement,
} from "react";
import { MINUTES_PER_DAY } from "../../simulation/clock/clock-types";
import { axisFractionOf, minuteForFraction, percentOf } from "../almanac/ShichenAxis";
import { SHICHEN, formatMinuteOfDay, normalizeMinuteOfDay, shichenForMinute } from "./shichen";

/** 预览读数最多每 80 ms 上抛一次，与 60 fps 的拖动解耦。 */
const PREVIEW_INTERVAL_MS = 80;
/** 方向键步长与 shichen.ts 的刻一致。 */
const KEY_STEP_MINUTES = 15;
/** 超过这个位移才算拖动，否则按点击处理（点到哪就是哪）。 */
const CLICK_SLOP_PX = 3;

export interface ShichenStripProps {
  minuteOfDay: number;
  /** 日出 / 日落分钟数；缺失时整条轨画单色，绝不拿默认刻度顶上。 */
  sunriseMinute?: number;
  sunsetMinute?: number;
  onSeek: (minuteOfDay: number) => void;
  /** 拖动中的预览分钟数，松手时以 null 收尾。 */
  onPreview?: (minuteOfDay: number | null) => void;
  /** 实时模式由电脑时钟驱动，轴只读。 */
  disabled?: boolean;
}

interface DragState {
  pointerId: number;
  startX: number;
  moved: boolean;
  minute: number;
  emittedAt: number;
}

export function ShichenStrip({
  minuteOfDay,
  sunriseMinute,
  sunsetMinute,
  onSeek,
  onPreview,
  disabled = false,
}: ShichenStripProps): ReactElement {
  const railRef = useRef<HTMLDivElement | null>(null);
  const pillRef = useRef<HTMLSpanElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const frameRef = useRef(0);
  const currentRef = useRef(minuteOfDay);
  const seekRef = useRef(onSeek);
  const previewRef = useRef(onPreview);

  currentRef.current = minuteOfDay;
  seekRef.current = onSeek;
  previewRef.current = onPreview;

  const writePill = useCallback((minute: number): void => {
    const pill = pillRef.current;
    if (pill) pill.style.left = percentOf(axisFractionOf(minute));
  }, []);

  const minuteAt = useCallback((clientX: number): number => {
    const rect = railRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return currentRef.current;
    const fraction = Math.min(0.999999, Math.max(0, (clientX - rect.left) / rect.width));
    return minuteForFraction(fraction);
  }, []);

  const flush = useCallback((): void => {
    frameRef.current = 0;
    const drag = dragRef.current;
    if (!drag) return;
    writePill(drag.minute);
    const now = performance.now();
    if (now - drag.emittedAt >= PREVIEW_INTERVAL_MS) {
      drag.emittedAt = now;
      previewRef.current?.(drag.minute);
    }
  }, [writePill]);

  const scheduleFrame = useCallback((): void => {
    if (frameRef.current !== 0) return;
    frameRef.current = requestAnimationFrame(flush);
  }, [flush]);

  // 游标只由 DOM 写：提交后的时刻进来时对齐一次，拖动中不被 React 覆盖。
  useEffect(() => {
    writePill(minuteOfDay);
  }, [minuteOfDay, writePill]);

  useEffect(() => {
    return () => {
      if (frameRef.current !== 0) cancelAnimationFrame(frameRef.current);
    };
  }, []);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (disabled) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const minute = minuteAt(event.clientX);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      moved: false,
      minute,
      emittedAt: 0,
    };
    railRef.current?.setPointerCapture(event.pointerId);
    railRef.current?.classList.add("is-dragging");
    writePill(minute);
    event.preventDefault();
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    drag.minute = minuteAt(event.clientX);
    if (Math.abs(event.clientX - drag.startX) > CLICK_SLOP_PX) drag.moved = true;
    scheduleFrame();
    event.preventDefault();
  };

  const release = (event: ReactPointerEvent<HTMLDivElement>, commitMinute: number | null): void => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (frameRef.current !== 0) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = 0;
    }
    const rail = railRef.current;
    rail?.classList.remove("is-dragging");
    if (rail?.hasPointerCapture(event.pointerId)) rail.releasePointerCapture(event.pointerId);
    previewRef.current?.(null);
    if (commitMinute !== null) seekRef.current(commitMinute);
    else writePill(currentRef.current);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (disabled) return;
    if (event.key === "Home") {
      event.preventDefault();
      seekRef.current(0);
      return;
    }
    if (event.key === "End") {
      event.preventDefault();
      seekRef.current(MINUTES_PER_DAY - 1);
      return;
    }
    const delta =
      event.key === "ArrowLeft" || event.key === "ArrowDown"
        ? -KEY_STEP_MINUTES
        : event.key === "ArrowRight" || event.key === "ArrowUp"
          ? KEY_STEP_MINUTES
          : 0;
    if (delta === 0) return;
    event.preventDefault();
    seekRef.current(normalizeMinuteOfDay(currentRef.current + delta));
  };

  const state = shichenForMinute(minuteOfDay);
  const riseFraction = typeof sunriseMinute === "number" ? axisFractionOf(sunriseMinute) : null;
  const setFraction = typeof sunsetMinute === "number" ? axisFractionOf(sunsetMinute) : null;
  const hasDaylight = riseFraction !== null && setFraction !== null;
  const railStyle = {
    "--cb-rise": percentOf(hasDaylight ? Math.min(riseFraction, setFraction) : 0),
    "--cb-set": percentOf(hasDaylight ? Math.max(riseFraction, setFraction) : 1),
  } as CSSProperties;

  return (
    <div className="cb-axis">
      <div
        ref={railRef}
        className={[hasDaylight ? "cb-axis__rail" : "cb-axis__rail is-flat", disabled ? "is-locked" : ""].filter(Boolean).join(" ")}
        role="slider"
        aria-disabled={disabled}
        tabIndex={disabled ? -1 : 0}
        aria-label="十二时辰轴"
        aria-valuemin={0}
        aria-valuemax={MINUTES_PER_DAY - 1}
        aria-valuenow={minuteOfDay}
        aria-valuetext={formatMinuteOfDay(minuteOfDay) + " " + state.primaryLabel}
        title={disabled ? "随今时：由电脑时钟驱动，切到「时序回溯」后可拖动" : "拖动轴，或用 ← → 改时刻"}
        style={railStyle}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(event) => {
          const drag = dragRef.current;
          release(event, drag && drag.moved ? drag.minute : minuteAt(event.clientX));
        }}
        onPointerCancel={(event) => release(event, null)}
        onKeyDown={handleKeyDown}
      >
        <div className="cb-axis__segs" aria-hidden="true">
          {SHICHEN.map((segment) => (
            <div
              key={segment.id}
              className="cb-axis__seg"
              data-current={segment.index === state.index}
              title={segment.label + " · " + segment.hourRange}
            >
              <span className="cb-axis__char">{segment.branch}</span>
            </div>
          ))}
        </div>
        {riseFraction !== null ? (
          <span
            className="cb-axis__sun cb-axis__sun--rise"
            style={{ left: percentOf(riseFraction) }}
            aria-hidden="true"
          />
        ) : null}
        {setFraction !== null ? (
          <span
            className="cb-axis__sun cb-axis__sun--set"
            style={{ left: percentOf(setFraction) }}
            aria-hidden="true"
          />
        ) : null}
        <span ref={pillRef} className="cb-axis__pill" aria-hidden="true" />
      </div>
    </div>
  );
}
