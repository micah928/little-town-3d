import { FESTIVALS } from "../calendar/festival-catalog";
import type { FestivalDefinition } from "../calendar/calendar-types";
import { EventRegistry } from "./event-registry";
import { BASE_EVENT_DEFINITIONS } from "./event-catalog";
import type {
  CityEventCategory,
  CityEventDefinition,
  EventVenueKind,
  EventWeatherPolicy,
} from "./event-types";

/**
 * The annual observances as city events.
 *
 * The calendar owns dates; this table owns what the city does on that date — how
 * much room it needs, whether rain may move it, and which later sprint is
 * allowed to hang decorations on it. Adding a festival is a row here plus a row
 * in festival-catalog.ts, never a new branch in the manager.
 */

interface FestivalEventSpec {
  venueKind: EventVenueKind;
  /** People the observance may gather; the manager still takes the smaller venue limit. */
  capacity: number;
  weatherPolicy: EventWeatherPolicy;
  announcementMinutes: number;
  tags: readonly string[];
}

const SPECS: Readonly<Record<string, FestivalEventSpec>> = {
  "start-of-spring": { venueKind: "plaza", capacity: 200, weatherPolicy: "postpone", announcementMinutes: 120, tags: ["seasonal", "market"] },
  "new-year": { venueKind: "street", capacity: 420, weatherPolicy: "ignore", announcementMinutes: 360, tags: ["family", "market"] },
  "lantern-festival": { venueKind: "market", capacity: 480, weatherPolicy: "postpone", announcementMinutes: 360, tags: ["lantern", "night", "market"] },
  qingming: { venueKind: "plaza", capacity: 260, weatherPolicy: "postpone", announcementMinutes: 180, tags: ["outdoor", "family"] },
  "buddha-birthday": { venueKind: "temple", capacity: 160, weatherPolicy: "indoor-only", announcementMinutes: 180, tags: ["temple", "religious"] },
  "dragon-boat": { venueKind: "waterway", capacity: 600, weatherPolicy: "postpone", announcementMinutes: 240, tags: ["water-race", "river", "spectacle"] },
  qixi: { venueKind: "street", capacity: 260, weatherPolicy: "postpone", announcementMinutes: 180, tags: ["market", "craft", "night"] },
  // A temple hall seats sixteen; the ghost procession takes the street and the river.
  "ghost-festival": { venueKind: "street", capacity: 220, weatherPolicy: "indoor-only", announcementMinutes: 240, tags: ["temple", "religious", "night"] },
  "mid-autumn": { venueKind: "street", capacity: 320, weatherPolicy: "postpone", announcementMinutes: 240, tags: ["night", "family", "moon"] },
  "double-ninth": { venueKind: "plaza", capacity: 220, weatherPolicy: "postpone", announcementMinutes: 120, tags: ["outdoor", "family"] },
  "start-of-winter": { venueKind: "street", capacity: 200, weatherPolicy: "ignore", announcementMinutes: 120, tags: ["seasonal", "food"] },
  "winter-solstice": { venueKind: "street", capacity: 300, weatherPolicy: "ignore", announcementMinutes: 180, tags: ["family", "food"] },
  "new-years-eve": { venueKind: "street", capacity: 400, weatherPolicy: "ignore", announcementMinutes: 240, tags: ["night", "family"] },
};

export const FESTIVAL_EVENT_PREFIX = "festival:";

export function festivalEventId(festivalId: string): string {
  return FESTIVAL_EVENT_PREFIX + festivalId;
}

export function isFestivalEventId(definitionId: string): boolean {
  return definitionId.startsWith(FESTIVAL_EVENT_PREFIX);
}

const CATEGORY: Readonly<Record<FestivalDefinition["category"], CityEventCategory>> = {
  festival: "festival",
  seasonal: "seasonal",
  religious: "religious",
};

export function festivalEventDefinition(festival: FestivalDefinition): CityEventDefinition {
  const spec = SPECS[festival.id];
  if (!spec) throw new Error(`festival has no event spec: ${festival.id}`);
  return {
    id: festivalEventId(festival.id),
    category: CATEGORY[festival.category],
    name: festival.name,
    description: festival.description,
    durationMinutes: festival.durationMinutes,
    preparationMinutes: festival.preparationMinutes,
    announcementMinutes: spec.announcementMinutes,
    venue: { kind: spec.venueKind, venueIds: [], capacity: spec.capacity },
    weatherPolicy: spec.weatherPolicy,
    tags: ["festival", festival.id, ...spec.tags],
  };
}

/**
 * The cooking that happens before the dragon boats take the water.
 *
 * It is a real bookable event rather than a phase of the race: residents walk
 * to the bank, wrap zongzi with the same crowd and walk network as any other
 * observance, and are gone before the first heat starts. Keeping it separate
 * also means the water director never sees a race that has not begun.
 */
export const DRAGON_BOAT_PREP_EVENT_ID = "festival:dragon-boat-prep";
/** How long before the race the preparation window opens. */
export const DRAGON_BOAT_PREP_LEAD_MINUTES = 60;
export const DRAGON_BOAT_PREP_DEFINITION: CityEventDefinition = {
  id: DRAGON_BOAT_PREP_EVENT_ID,
  category: "festival",
  name: "端午备粽",
  description: "龙舟下水前，居民在河岸包粽备赛。",
  durationMinutes: DRAGON_BOAT_PREP_LEAD_MINUTES,
  preparationMinutes: 0,
  announcementMinutes: 90,
  venue: { kind: "waterway", venueIds: [], capacity: 120 },
  weatherPolicy: "ignore",
  tags: ["festival", "dragon-boat", "preparation", "food"],
};

/** Every observance of the year as a bookable event definition. */
export const FESTIVAL_EVENT_DEFINITIONS: readonly CityEventDefinition[] = FESTIVALS.map(festivalEventDefinition);

/** Festival definitions plus the everyday public events, one registry. */
export function createFestivalRegistry(): EventRegistry {
  return new EventRegistry([...BASE_EVENT_DEFINITIONS, ...FESTIVAL_EVENT_DEFINITIONS, DRAGON_BOAT_PREP_DEFINITION]);
}

/** True for the dragon-boat style observances that need the water. */
export function isWaterRaceDefinition(definition: CityEventDefinition): boolean {
  return definition.tags?.includes("water-race") === true;
}
