import type { CityEvent, CityEventCategory, CityEventStatus } from "./event-types";
import { festivalMarketGoods } from "./festival-presentation";

/**
 * What a live market or festival does to ordinary shopping.
 *
 * The effect is deliberately small and entirely on the demand side: people are
 * already out, so a walk to a further shop costs them less; and a market day puts
 * one more errand in front of each household. Every purchase still goes through
 * the stage-6 checkout, so a festival cannot mint money or goods.
 */
export interface FestivalShoppingEffect {
  /** Multiplier on the `walk` term of the shop score; below one tolerates a longer walk. */
  walkFactor: number;
  /** Extra shopping needs a household may open while the market is running. */
  intentBonus: number;
  eventIds: readonly string[];
  /** Seasonal goods the running observances feature; ordinary checkout still applies. */
  goods: readonly string[];
}

export const NO_FESTIVAL_EFFECT: FestivalShoppingEffect = { walkFactor: 1, intentBonus: 0, eventIds: [], goods: [] };

/** A market is only a market while people are actually standing in it, stalls open included. */
const TRADING_STATUSES: ReadonlySet<CityEventStatus> = new Set<CityEventStatus>([
  "active",
  "peak",
  "winding-down",
]);

const TRADING_CATEGORIES: ReadonlySet<CityEventCategory> = new Set<CityEventCategory>([
  "market",
  "festival",
  "religious",
  "commercial",
]);

const TRADING_TAGS: ReadonlySet<string> = new Set(["market", "lantern", "stalls", "commerce"]);

export const FESTIVAL_WALK_FACTOR = 0.8;
export const FESTIVAL_INTENT_BONUS = 1;

/** True when this event puts stalls or crowds on a street people shop in. */
export function tradesInTheStreet(event: CityEvent): boolean {
  if (!TRADING_STATUSES.has(event.status)) return false;
  if (TRADING_CATEGORIES.has(event.category)) return true;
  return (event.tags ?? []).some((tag) => TRADING_TAGS.has(tag));
}

/**
 * Collapses every live market into one shopping effect. Two markets at once are
 * no better than one for the household budget, so the numbers do not stack; the
 * ids are kept so a panel can name what is running.
 */
export function festivalShoppingEffect(events: readonly CityEvent[]): FestivalShoppingEffect {
  const trading = events.filter(tradesInTheStreet);
  if (trading.length === 0) return NO_FESTIVAL_EFFECT;
  const goods = new Set<string>();
  for (const event of trading) {
    for (const goodsId of festivalMarketGoods(event.definitionId)) goods.add(goodsId);
  }
  return {
    walkFactor: FESTIVAL_WALK_FACTOR,
    intentBonus: FESTIVAL_INTENT_BONUS,
    eventIds: trading.map((event) => event.id),
    goods: [...goods],
  };
}
