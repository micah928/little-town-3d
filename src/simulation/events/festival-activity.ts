import type { ActivityType } from "../schedules/activity-types";
import type { EventRole } from "./event-participation";

/**
 * What a festival asks residents to do. The activity is a normal schedule
 * activity, so the walk network and the activity director keep owning motion;
 * the label is only for panels and evidence.
 */
export type FestivalActivityKind =
  | "family-reunion"
  | "new-year-visit"
  | "lantern-watch"
  | "dragon-boat-prepare"
  | "dragon-boat-watch"
  | "moon-watch"
  | "spring-outing"
  | "qixi-wish"
  | "ghost-lantern"
  | "double-ninth-climb"
  | "winter-solstice-visit";

export interface FestivalActivitySpec {
  kind: FestivalActivityKind;
  label: string;
  /** The real ActivityType recorded on the walk request. */
  activity: ActivityType;
  /** The role a volunteer takes when the festival is active. */
  role: EventRole;
  /** New Year visits go to another household's gate instead of the venue. */
  householdVisits: boolean;
}

/** Preparation gets its own window so the race crowd is measured separately. */
export const DRAGON_BOAT_PREPARE: FestivalActivitySpec = {
  kind: "dragon-boat-prepare",
  label: "包粽",
  activity: "crafting",
  role: "participant",
  householdVisits: false,
};

const SPECS: Readonly<Record<string, FestivalActivitySpec>> = {
  "festival:new-years-eve": {
    kind: "family-reunion",
    label: "守岁",
    activity: "family_time",
    role: "resident",
    householdVisits: false,
  },
  "festival:new-year": {
    kind: "new-year-visit",
    label: "拜年",
    activity: "visiting",
    role: "visitor",
    householdVisits: true,
  },
  "festival:lantern-festival": {
    kind: "lantern-watch",
    label: "观灯",
    activity: "entertainment",
    role: "spectator",
    householdVisits: false,
  },
  "festival:dragon-boat": {
    kind: "dragon-boat-watch",
    label: "观赛",
    activity: "entertainment",
    role: "spectator",
    householdVisits: false,
  },
  "festival:qingming": {
    kind: "spring-outing",
    label: "踏青",
    activity: "family_time",
    role: "resident",
    householdVisits: false,
  },
  "festival:qixi": {
    kind: "qixi-wish",
    label: "乞巧",
    activity: "crafting",
    role: "participant",
    householdVisits: false,
  },
  "festival:ghost-festival": {
    kind: "ghost-lantern",
    label: "放河灯",
    activity: "praying",
    role: "participant",
    householdVisits: false,
  },
  "festival:double-ninth": {
    kind: "double-ninth-climb",
    label: "登高",
    activity: "entertainment",
    role: "participant",
    householdVisits: false,
  },
  "festival:winter-solstice": {
    kind: "winter-solstice-visit",
    label: "贺冬",
    activity: "visiting",
    role: "visitor",
    householdVisits: false,
  },
  "festival:dragon-boat-prep": DRAGON_BOAT_PREPARE,
  "festival:mid-autumn": {
    kind: "moon-watch",
    label: "赏月",
    activity: "family_time",
    role: "participant",
    householdVisits: false,
  },
};

/** The festival-specific behaviour for a city event, if the catalogue gives it one. */
export function festivalActivityFor(definitionId: string): FestivalActivitySpec | null {
  return SPECS[definitionId] ?? null;
}
