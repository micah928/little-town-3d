import { almanacAt } from "../../simulation/almanac";
import { DEFAULT_ALMANAC_SETTINGS, type MoonState } from "../../simulation/almanac/almanac-types";
import { calendarDateAt, dayOfYear, festivalOccurrences } from "../../simulation/calendar/calendar";
import { MINUTES_PER_DAY } from "../../simulation/calendar/calendar-types";
import { FESTIVALS } from "../../simulation/calendar/festival-catalog";
import { formatMinuteOfDay } from "../../simulation/clock/clock-types";
import { festivalActivityFor } from "../../simulation/events/festival-activity";
import type { FestivalPresentationState } from "../../simulation/events/festival-presentation";
import type { RiverOperationsPolicy } from "../../simulation/events/river-operations";
import { solarState } from "../../render/environment/sky/solar";

export interface UpcomingFestivalRow {
  id: string;
  name: string;
  startMinute: number;
  minutesUntilStart: number;
  /** 0-based display window; 0/1 for single-night observances. */
  windowIndex: number;
  windowCount: number;
}

/**
 * The next few observances after this minute, across the year boundary.
 * Reads the same catalogue the scheduler books from, so the panel can never
 * promise a festival the event layer does not know about.
 */
export function upcomingFestivals(nowMinute: number, limit = 3): UpcomingFestivalRow[] {
  const now = Math.max(0, Math.floor(nowMinute));
  const year = calendarDateAt(now).year;
  const pool = [
    ...festivalOccurrences(FESTIVALS, year),
    ...festivalOccurrences(FESTIVALS, year + 1),
  ];
  return pool
    .map((occurrence) => {
      const window = occurrence.windows.find((candidate) => candidate.startMinute > now);
      return window ? { occurrence, window } : null;
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    .sort((a, b) => a.window.startMinute - b.window.startMinute || a.occurrence.definition.id.localeCompare(b.occurrence.definition.id))
    .slice(0, Math.max(0, limit))
    .map(({ occurrence, window }) => ({
      id: occurrence.definition.id,
      name: occurrence.definition.name,
      startMinute: window.startMinute,
      minutesUntilStart: window.startMinute - now,
      windowIndex: window.index,
      windowCount: occurrence.windows.length,
    }));
}

/**
 * Whole days until the next solar term opens; 0 on the day one opens.
 *
 * The terms are uneven in length now (they follow the sun, not a 15-day grid),
 * so this reads the next term's real date instead of counting on a modulus.
 */
export function daysToNextTerm(dayIndex: number): number {
  const day = Math.max(0, Math.floor(dayIndex));
  const snapshot = almanacAt(day * MINUTES_PER_DAY, DEFAULT_ALMANAC_SETTINGS);
  return Math.max(0, Math.round(snapshot.nextTerm.startMinute / MINUTES_PER_DAY) - day);
}

/** Visitor-facing name for the moon at this instant. */
export function moonPhaseLabel(moon: Pick<MoonState, "phase" | "illumination">): string {
  const phase = ((moon.phase % 1) + 1) % 1;
  if (phase < 0.02 || phase > 0.98) return "朔月";
  if (phase < 0.22) return "蛾眉月";
  if (phase < 0.28) return "上弦月";
  if (phase < 0.47) return "盈凸月";
  if (phase <= 0.53) return "望月";
  if (phase < 0.72) return "亏凸月";
  if (phase < 0.78) return "下弦月";
  return "残月";
}

/** The part of the night the moon stands at least 10° above the horizon. */
export function moonViewingWindow(dayIndex: number, phase: number): string | null {
  let start = -1;
  let end = -1;
  for (let minute = 18 * 60; minute <= 29 * 60; minute += 10) {
    const sampleDay = dayIndex + Math.floor(minute / MINUTES_PER_DAY);
    const elevation = solarState(minute % MINUTES_PER_DAY, dayOfYear(sampleDay), phase).moonElevationDeg;
    if (elevation < 10) continue;
    if (start < 0) start = minute;
    end = minute;
  }
  if (start < 0 || end - start < 60) return null;
  const nextDay = end % MINUTES_PER_DAY <= start % MINUTES_PER_DAY;
  return `${formatMinuteOfDay(start)}–${nextDay ? "次日 " : ""}${formatMinuteOfDay(end)}`;
}

/** 「端午赛段封航 · 停航」 for the one river line in the panel. */
export function riverPolicyLabel(policy: RiverOperationsPolicy | undefined): string {
  if (!policy || policy.level === "normal") return "常行";
  if (policy.closed) return `${policy.reason} · 停航`;
  return `${policy.reason} · ${Math.round(policy.serviceFactor * 100)}% 班次`;
}

export interface FestivalNowRow {
  id: string;
  name: string;
  stage: "筹备" | "进行" | "收束";
  windowLabel: string;
  windowIndex: number;
  windowCount: number;
  activityLabel: string;
  detail: string;
}

/**
 * The current observance, in the panel's own words. The calendar owns dates and
 * the presentation profile owns the programme; this function only joins them
 * with the live river and moon so the reader never sees a stale promise.
 */
export function festivalNowRows(input: {
  states: readonly FestivalPresentationState[];
  nowMinute: number;
  river?: RiverOperationsPolicy;
  moon?: Pick<MoonState, "phase" | "illumination">;
  dayIndex: number;
  next?: { id: string; name: string; windowStartMinute: number };
}): FestivalNowRow[] {
  const river = riverPolicyLabel(input.river);
  return input.states
    .filter((state) => state.phase !== "upcoming")
    .slice()
    .sort((a, b) => b.profile.priority - a.profile.priority || a.startMinute - b.startMinute)
    .map((state) => {
      const activity = festivalActivityFor(`festival:${state.festivalId}`);
      const stage: FestivalNowRow["stage"] =
        state.phase === "preparing"
          ? "筹备"
          : input.nowMinute >= state.endMinute - state.profile.lifecycle.windDownMinutes
            ? "收束"
            : "进行";
      const endCrossesDay = state.endMinute % MINUTES_PER_DAY <= state.startMinute % MINUTES_PER_DAY;
      const windowLabel = `本场 ${formatMinuteOfDay(state.startMinute)}–${endCrossesDay ? "次日 " : ""}${formatMinuteOfDay(state.endMinute)}`;
      let detail = river;
      if (state.festivalId === "new-year") detail = `拜年走访 · 河运 ${river}`;
      else if (state.festivalId === "new-years-eve") {
        detail = input.next?.id === "new-year"
          ? `守岁围炉 · 元日 ${formatMinuteOfDay(input.next.windowStartMinute)} 开`
          : "守岁围炉 · 爆竹迎年";
      } else if (state.festivalId === "lantern-festival") detail = `灯会 · ${river}`;
      else if (state.festivalId === "dragon-boat") {
        detail = `竞渡 ${formatMinuteOfDay(state.startMinute)} 开赛 · ${river}`;
      } else if (state.festivalId === "mid-autumn" && input.moon) {
        const window = moonViewingWindow(input.dayIndex, input.moon.phase);
        detail = `月相 ${moonPhaseLabel(input.moon)} ${Math.round(input.moon.illumination * 100)}% · 赏月 ${window ?? "入夜后"}`;
      } else if (state.festivalId === "qingming") detail = `插柳踏青 · 河运 ${river}`;
      else if (state.festivalId === "qixi") detail = `乞巧陈瓜 · 河运 ${river}`;
      else if (state.festivalId === "ghost-festival") detail = `夜放河灯 · 河运 ${river}`;
      else if (state.festivalId === "double-ninth") detail = `登高赏菊 · 河运 ${river}`;
      else if (state.festivalId === "winter-solstice") detail = `贺冬馄饨 · 河运 ${river}`;
      return {
        id: state.festivalId,
        name: state.name,
        stage,
        windowLabel,
        windowIndex: state.windowIndex,
        windowCount: state.windowCount,
        activityLabel: activity?.label ?? "岁时活动",
        detail,
      };
    });
}

/** 「正月十五」 plus the season day, for the calendar panel's header line. */
export function seasonLine(seasonLabel: string, seasonDay: number, daysLeft: number): string {
  return `${seasonLabel} · 第 ${seasonDay} 日 · 还剩 ${daysLeft} 天`;
}
