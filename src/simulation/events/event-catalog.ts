import { EventRegistry } from "./event-registry";
import type { CityEventDefinition } from "./event-types";

/**
 * Everyday public events the city can already run. Festivals get their own
 * catalogue in Sprint 4; these three exist so the manager has something real to
 * schedule and so later sprints (stalls, performances, temple fairs) can reuse
 * the same definitions instead of inventing parallel ones.
 */
export const BASE_EVENT_DEFINITIONS: readonly CityEventDefinition[] = [
  {
    id: "market-day",
    category: "market",
    name: "街市集",
    description: "主街两侧摆出临时摊案，附近铺户延长营业。",
    durationMinutes: 240,
    preparationMinutes: 90,
    announcementMinutes: 60,
    venue: { kind: "market", venueIds: [], capacity: 260 },
    weatherPolicy: "postpone",
    tags: ["stalls", "commerce"],
  },
  {
    id: "temple-fair",
    category: "religious",
    name: "庙会",
    description: "寺庙前庭设香案与摊棚，香客与看客同来。",
    durationMinutes: 300,
    preparationMinutes: 120,
    announcementMinutes: 90,
    venue: { kind: "temple", venueIds: [], capacity: 180 },
    weatherPolicy: "postpone",
    tags: ["incense", "stalls"],
  },
  {
    id: "street-performance",
    category: "public",
    name: "街头演出",
    description: "桥头空地上的一场说唱与百戏，围观者自带板凳。",
    durationMinutes: 90,
    preparationMinutes: 30,
    announcementMinutes: 30,
    venue: { kind: "plaza", venueIds: [], capacity: 120 },
    weatherPolicy: "cancel",
    tags: ["performance"],
  },
  {
    id: "supply-convoy",
    category: "commercial",
    name: "货船集中到港",
    description: "铺户缺货时，码头加开一次集中卸货，脚夫与车马一同上工。",
    durationMinutes: 120,
    preparationMinutes: 60,
    announcementMinutes: 45,
    venue: { kind: "dock", venueIds: [], capacity: 80 },
    weatherPolicy: "postpone",
    tags: ["cargo", "commerce"],
  },
];

export function createBaseEventRegistry(): EventRegistry {
  return new EventRegistry(BASE_EVENT_DEFINITIONS);
}
