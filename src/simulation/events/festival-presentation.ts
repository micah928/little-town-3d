/**
 * The presentation contract for one observance: what a festival wants to
 * show, who takes part and how the river behaves. It is deliberately pure
 * simulation data — render/UI read it, never the other way around.
 *
 * Keeping this separate from the calendar and the event scheduler prevents a
 * second festival system: the calendar owns dates and windows, the scheduler
 * owns venues, and this module only maps a known festival id to a presentation
 * profile.
 */
import {
  calendarDateAt,
  festivalOccurrences,
  festivalPhaseAt,
  festivalWindowAt,
  nextFestivalWindow,
} from "../calendar/calendar";
import { FESTIVALS } from "../calendar/festival-catalog";
import type { FestivalDefinition, FestivalOccurrence, FestivalPhase } from "../calendar/calendar-types";

export type FestivalDecorationKind =
  | "lantern"
  | "lantern-string"
  | "peach-wood"
  | "door-god"
  | "river-lantern"
  | "sky-lantern"
  | "firework"
  | "firecracker"
  | "market-stall"
  | "dragon-boat-flag"
  | "chrysanthemum"
  | "moon-viewing-table"
  | "willow-branch";

export type FestivalRole =
  | "resident"
  | "visitor"
  | "vendor"
  | "performer"
  | "participant"
  | "spectator";

export type FestivalRiverPolicy = "normal" | "reduced" | "lantern-zone" | "race-course";

export interface FestivalLightingProfile {
  /** Multiplier for the ordinary night lantern/window light budget. */
  nightBoost: number;
  /** Relative lantern density along the real street/river geometry. */
  lanternDensity: number;
  /** Whether building windows may warm up for this observance. */
  windowLights: boolean;
  /** 0 keeps lamps dominant, 1 lets the moon dominate the night. */
  moonPriority: number;
}

export interface FestivalMarketProfile {
  /** 0 … 1 of the ordinary stall budget, never an absolute count. */
  stallRatio: number;
  /** Featured goods for this observance; every id must already exist in the economy catalog. */
  goods: readonly string[];
}

export interface FestivalRiverProfile {
  policy: FestivalRiverPolicy;
  /** True only for the race course or the lantern water itself. */
  closedWater: boolean;
  /** Cargo/ambient service multiplier while the observance is active. */
  nightServiceFactor: number;
}

export interface FestivalFireworkProfile {
  /** Wall-clock window; end <= start wraps past midnight. */
  startMinute: number;
  endMinute: number;
  /** Maximum bursts per active profile; the renderer caps the shared buffer. */
  bursts: number;
}

export interface FestivalLifecycleProfile {
  preparationMinutes: number;
  /** Number of display nights; 1 for a single-evening observance. */
  nights: number;
  windDownMinutes: number;
}

export interface FestivalPresentationProfile {
  festivalId: string;
  name: string;
  /** Higher wins when two observances overlap on one venue or waterway. */
  priority: number;
  decorations: readonly FestivalDecorationKind[];
  roles: readonly FestivalRole[];
  lighting: FestivalLightingProfile;
  market: FestivalMarketProfile;
  river: FestivalRiverProfile;
  lifecycle: FestivalLifecycleProfile;
  /** Optional profile-driven pyrotechnic window over the bank anchors. */
  fireworks?: FestivalFireworkProfile;
}

export interface FestivalPresentationState {
  festivalId: string;
  name: string;
  phase: FestivalPhase;
  /** 0-based display window and total windows; 0/1 for single-night events. */
  windowIndex: number;
  windowCount: number;
  night: number;
  startMinute: number;
  endMinute: number;
  profile: FestivalPresentationProfile;
}

const GENERIC: FestivalPresentationProfile = {
  festivalId: "generic",
  name: "岁时活动",
  priority: 0,
  decorations: ["lantern", "market-stall"],
  roles: ["resident", "visitor", "vendor"],
  lighting: { nightBoost: 1, lanternDensity: 1, windowLights: true, moonPriority: 0 },
  market: { stallRatio: 0.6, goods: ["wine", "fruit", "meal"] },
  river: { policy: "normal", closedWater: false, nightServiceFactor: 1 },
  lifecycle: { preparationMinutes: 2 * 24 * 60, nights: 1, windDownMinutes: 60 },
};

const PROFILE_DATA: readonly FestivalPresentationProfile[] = [
  {
    festivalId: "new-years-eve",
    name: "除夕",
    priority: 40,
    decorations: ["peach-wood", "door-god", "lantern", "firecracker", "firework"],
    roles: ["resident", "visitor", "vendor"],
    lighting: { nightBoost: 1.35, lanternDensity: 1.2, windowLights: true, moonPriority: 0 },
    market: { stallRatio: 0.5, goods: ["peach-wood-charm"] },
    river: { policy: "reduced", closedWater: false, nightServiceFactor: 0.35 },
    lifecycle: { preparationMinutes: 2 * 24 * 60, nights: 1, windDownMinutes: 90 },
    fireworks: { startMinute: 23 * 60 + 30, endMinute: 30, bursts: 8 },
  },
  {
    festivalId: "new-year",
    name: "元日",
    priority: 30,
    decorations: ["peach-wood", "door-god", "lantern", "firework"],
    roles: ["resident", "visitor", "vendor"],
    lighting: { nightBoost: 1.15, lanternDensity: 1, windowLights: true, moonPriority: 0 },
    market: { stallRatio: 0.65, goods: ["peach-wood-charm"] },
    river: { policy: "reduced", closedWater: false, nightServiceFactor: 0.5 },
    lifecycle: { preparationMinutes: 2 * 24 * 60, nights: 1, windDownMinutes: 60 },
    fireworks: { startMinute: 19 * 60, endMinute: 22 * 60, bursts: 6 },
  },
  {
    festivalId: "lantern-festival",
    name: "元宵",
    priority: 50,
    decorations: ["lantern", "lantern-string", "river-lantern", "sky-lantern", "market-stall", "firework"],
    roles: ["visitor", "vendor", "performer"],
    lighting: { nightBoost: 1.5, lanternDensity: 1.5, windowLights: true, moonPriority: 0.15 },
    market: { stallRatio: 1, goods: ["festival-lantern", "lamp"] },
    river: { policy: "lantern-zone", closedWater: false, nightServiceFactor: 0.25 },
    lifecycle: { preparationMinutes: 3 * 24 * 60, nights: 5, windDownMinutes: 120 },
    fireworks: { startMinute: 19 * 60, endMinute: 23 * 60, bursts: 8 },
  },
  {
    festivalId: "dragon-boat",
    name: "端午",
    priority: 45,
    decorations: ["dragon-boat-flag", "market-stall", "lantern", "firework"],
    roles: ["participant", "spectator", "vendor"],
    lighting: { nightBoost: 0.9, lanternDensity: 0.8, windowLights: false, moonPriority: 0 },
    market: { stallRatio: 0.8, goods: ["zongzi", "mugwort-bundle"] },
    river: { policy: "race-course", closedWater: true, nightServiceFactor: 0.4 },
    lifecycle: { preparationMinutes: 2 * 24 * 60, nights: 1, windDownMinutes: 90 },
    fireworks: { startMinute: 20 * 60, endMinute: 22 * 60, bursts: 6 },
  },
  {
    festivalId: "qingming",
    name: "清明",
    priority: 20,
    decorations: ["willow-branch", "market-stall", "lantern"],
    roles: ["resident", "visitor", "vendor"],
    lighting: { nightBoost: 0.85, lanternDensity: 0.8, windowLights: false, moonPriority: 0.35 },
    market: { stallRatio: 0.55, goods: ["fruit", "wine"] },
    river: { policy: "normal", closedWater: false, nightServiceFactor: 0.8 },
    lifecycle: { preparationMinutes: 24 * 60, nights: 1, windDownMinutes: 60 },
  },
  {
    festivalId: "qixi",
    name: "七夕",
    priority: 25,
    decorations: ["lantern-string", "moon-viewing-table", "market-stall", "lantern"],
    roles: ["resident", "visitor", "vendor"],
    lighting: { nightBoost: 1.2, lanternDensity: 1.2, windowLights: true, moonPriority: 0.55 },
    market: { stallRatio: 0.65, goods: ["festival-lantern", "fruit"] },
    river: { policy: "reduced", closedWater: false, nightServiceFactor: 0.75 },
    lifecycle: { preparationMinutes: 24 * 60, nights: 1, windDownMinutes: 60 },
  },
  {
    festivalId: "ghost-festival",
    name: "中元",
    priority: 30,
    decorations: ["river-lantern", "lantern", "market-stall"],
    roles: ["resident", "visitor", "participant", "vendor"],
    lighting: { nightBoost: 0.9, lanternDensity: 1, windowLights: false, moonPriority: 0.3 },
    market: { stallRatio: 0.55, goods: ["festival-lantern", "fruit"] },
    river: { policy: "lantern-zone", closedWater: false, nightServiceFactor: 0.3 },
    lifecycle: { preparationMinutes: 48 * 60, nights: 1, windDownMinutes: 90 },
  },
  {
    festivalId: "double-ninth",
    name: "重阳",
    priority: 22,
    decorations: ["chrysanthemum", "moon-viewing-table", "market-stall", "lantern"],
    roles: ["resident", "visitor", "vendor"],
    lighting: { nightBoost: 0.9, lanternDensity: 0.9, windowLights: false, moonPriority: 0.5 },
    market: { stallRatio: 0.6, goods: ["wine", "fruit"] },
    river: { policy: "reduced", closedWater: false, nightServiceFactor: 0.75 },
    lifecycle: { preparationMinutes: 24 * 60, nights: 1, windDownMinutes: 60 },
  },
  {
    festivalId: "winter-solstice",
    name: "冬至",
    priority: 25,
    decorations: ["lantern", "market-stall"],
    roles: ["resident", "visitor", "vendor"],
    lighting: { nightBoost: 1.2, lanternDensity: 1.1, windowLights: true, moonPriority: 0 },
    market: { stallRatio: 0.65, goods: ["wine", "fruit"] },
    river: { policy: "reduced", closedWater: false, nightServiceFactor: 0.7 },
    lifecycle: { preparationMinutes: 24 * 60, nights: 1, windDownMinutes: 60 },
  },
  {
    festivalId: "mid-autumn",
    name: "中秋",
    priority: 35,
    decorations: ["moon-viewing-table", "chrysanthemum", "lantern", "firework"],
    roles: ["resident", "visitor", "vendor"],
    lighting: { nightBoost: 0.8, lanternDensity: 0.7, windowLights: true, moonPriority: 1 },
    market: { stallRatio: 0.7, goods: ["mooncake", "festival-lantern"] },
    river: { policy: "reduced", closedWater: false, nightServiceFactor: 0.45 },
    lifecycle: { preparationMinutes: 2 * 24 * 60, nights: 1, windDownMinutes: 90 },
    fireworks: { startMinute: 19 * 60, endMinute: 22 * 60 + 30, bursts: 8 },
  },
];

const PROFILE_BY_ID = new Map(PROFILE_DATA.map((profile) => [profile.festivalId, profile]));

/** Featured goods for a festival event; non-festival event ids have none. */
export function festivalMarketGoods(definitionId: string): readonly string[] {
  const prefix = "festival:";
  if (!definitionId.startsWith(prefix)) return [];
  return PROFILE_BY_ID.get(definitionId.slice(prefix.length))?.market.goods ?? [];
}

export class FestivalPresentationController {
  private readonly definitions: readonly FestivalDefinition[];
  private readonly profiles = new Map<string, FestivalPresentationProfile>();
  private cacheKey = "";
  private cacheValue: FestivalPresentationState[] = [];
  private readonly occurrencesByYear = new Map<number, FestivalOccurrence[]>();

  constructor(definitions: readonly FestivalDefinition[] = FESTIVALS) {
    this.definitions = definitions;
    for (const profile of PROFILE_DATA) this.profiles.set(profile.festivalId, profile);
  }

  profileFor(festivalId: string): FestivalPresentationProfile {
    return this.profiles.get(festivalId) ?? { ...GENERIC, festivalId };
  }

  /** All observances preparing, active, or opening within `horizonMinutes`. */
  at(totalMinutes: number, horizonMinutes = 3 * 24 * 60): FestivalPresentationState[] {
    const key = `${Math.floor(totalMinutes)}:${horizonMinutes}`;
    if (this.cacheKey === key) return this.cacheValue;
    const year = calendarDateAt(totalMinutes).year;
    const states: FestivalPresentationState[] = [];
    for (let cursor = year - 1; cursor <= year + 2; cursor++) {
      let occurrences = this.occurrencesByYear.get(cursor);
      if (!occurrences) {
        occurrences = festivalOccurrences(this.definitions, cursor);
        this.occurrencesByYear.set(cursor, occurrences);
      }
      for (const occurrence of occurrences) {
        const phase = festivalPhaseAt(occurrence, totalMinutes);
        if (phase === "ended") continue;
        const active = festivalWindowAt(occurrence, totalMinutes);
        const next = active ?? nextFestivalWindow(occurrence, totalMinutes);
        if (!next) continue;
        if (phase !== "active" && next.startMinute - totalMinutes > horizonMinutes) continue;
        states.push({
          festivalId: occurrence.definition.id,
          name: occurrence.definition.name,
          phase,
          windowIndex: next.index,
          windowCount: occurrence.windows.length,
          night: next.night,
          startMinute: next.startMinute,
          endMinute: next.endMinute,
          profile: this.profileFor(occurrence.definition.id),
        });
      }
    }
    states.sort((a, b) => a.startMinute - b.startMinute || b.profile.priority - a.profile.priority);
    this.cacheKey = key;
    this.cacheValue = states;
    return states;
  }
}
