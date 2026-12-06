import type { BusinessType } from "../occupations/business-types";
import type { CityEvent, CityEventStatus } from "./event-types";
import type { StallLayout } from "./stall-layout";

/**
 * Temporary market stalls, owned by the event that opened them.
 *
 * A stall is a real merchant standing in a real street slot, selling goods that
 * are already in that merchant's inventory — the numbers below come from the
 * economy, never from a table of pretend stock. Stock is not moved or deducted
 * here: Sprint 7 routes sales through the existing transaction engine, which is
 * also why a stall's units can only shrink when a customer actually buys.
 */

/** Statuses in which stalls are standing. */
const STANDING: ReadonlySet<CityEventStatus> = new Set<CityEventStatus>(["active", "peak", "winding-down"]);
/** Statuses in which they are serving. */
const OPEN: ReadonlySet<CityEventStatus> = new Set<CityEventStatus>(["active", "peak"]);
/** Stalls per event cap; a street fair is not an infinite bazaar. */
export const MAX_STALLS_PER_EVENT = 18;
/** Ordinary stalls display a quarter of the shop shelf; seasonal stalls commit their featured stock. */
const STALL_STOCK_SHARE = 0.25;
const STALL_STOCK_MAX = 24;

export interface StallGoods {
  goodsId: string;
  units: number;
}

/** One pile on a stall's table; a seasonal stall may lay out several. */
export interface StallStock {
  goodsId: string;
  units: number;
  capacity: number;
}

export interface StallMerchant {
  businessId: string;
  businessType: BusinessType;
  businessName: string;
  inventoryId: string;
  residentId?: string;
  goods: readonly StallGoods[];
}

export interface MarketStall {
  id: string;
  eventId: string;
  venueId: string;
  name: string;
  position: { x: number; z: number };
  rotation: number;
  businessId: string;
  businessType: BusinessType;
  merchantResidentId?: string;
  /** Lead good, kept for callers that show one label per stall. */
  goodsId: string;
  /** Every pile on the table; the first entry is the lead good. */
  goods: readonly StallStock[];
  inventoryId: string;
  /** Total units across every pile; sales deduct from both this and `goods`. */
  units: number;
  capacity: number;
  isOpen: boolean;
}

export interface MarketStallSnapshot {
  id: string;
  eventId: string;
  venueId: string;
  name: string;
  x: number;
  z: number;
  rotation: number;
  businessType: BusinessType;
  goodsId: string;
  goods: readonly StallStock[];
  units: number;
  capacity: number;
  isOpen: boolean;
}

export interface MarketStallStats {
  stalls: number;
  open: number;
  events: number;
  refused: number;
}

export interface MarketStallOptions {
  /** Asked for a venue; returns legal slots or a reason why not. */
  layoutFor: (venueId: string, count: number) => StallLayout;
  /** Current merchants with real stock; called when an event opens. */
  merchants: () => readonly StallMerchant[];
  /** Seasonal goods this event features; stalls prefer merchants that stock them. */
  goodsForEvent?: (event: CityEvent) => readonly string[];
}

/** What the engine needs from the stall layer: a snapshot, nothing else. */
export interface MarketStallSource {
  snapshot(): MarketStallSnapshot[];
}

const MARKET_TAGS = new Set(["market", "lantern"]);
const MARKET_CATEGORIES = new Set(["market", "festival", "religious"]);

/** True when this event is the kind that puts stalls on the street. */
export function wantsMarketStalls(event: CityEvent): boolean {
  if (!STANDING.has(event.status)) return false;
  if (MARKET_CATEGORIES.has(event.category)) return true;
  return (event.tags ?? []).some((tag) => MARKET_TAGS.has(tag));
}

export class MarketStallSystem {
  private readonly layoutFor: MarketStallOptions["layoutFor"];
  private readonly merchants: MarketStallOptions["merchants"];
  private readonly goodsForEvent: MarketStallOptions["goodsForEvent"];
  private readonly byEvent = new Map<string, MarketStall[]>();
  private refusals = 0;

  constructor(options: MarketStallOptions) {
    this.layoutFor = options.layoutFor;
    this.merchants = options.merchants;
    this.goodsForEvent = options.goodsForEvent;
  }

  /**
   * Reconcile stalls with the events that are running. Safe to call every tick:
   * an event keeps the same stalls, a closing event loses them, and a cancelled
   * event never leaves a leftover awning on the street.
   */
  sync(events: readonly CityEvent[]): void {
    const live = new Set<string>();
    for (const event of events) {
      live.add(event.id);
      const standing = wantsMarketStalls(event);
      const existing = this.byEvent.get(event.id);
      if (!standing) {
        this.byEvent.delete(event.id);
        continue;
      }
      const open = OPEN.has(event.status);
      if (existing) {
        for (const stall of existing) stall.isOpen = open;
        continue;
      }
      this.byEvent.set(event.id, this.create(event));
    }
    for (const eventId of [...this.byEvent.keys()]) {
      if (!live.has(eventId)) this.byEvent.delete(eventId);
    }
  }

  all(): MarketStall[] {
    return [...this.byEvent.values()].flat();
  }

  forEvent(eventId: string): readonly MarketStall[] {
    return this.byEvent.get(eventId) ?? [];
  }

  snapshot(): MarketStallSnapshot[] {
    return this.all().map((stall) => ({
      id: stall.id,
      eventId: stall.eventId,
      venueId: stall.venueId,
      name: stall.name,
      x: stall.position.x,
      z: stall.position.z,
      rotation: stall.rotation,
      businessType: stall.businessType,
      goodsId: stall.goodsId,
      goods: stall.goods.map((line) => ({ ...line })),
      units: stall.units,
      capacity: stall.capacity,
      isOpen: stall.isOpen,
    }));
  }

  stats(): MarketStallStats {
    const stalls = this.all();
    return {
      stalls: stalls.length,
      open: stalls.filter((stall) => stall.isOpen).length,
      events: this.byEvent.size,
      refused: this.refusals,
    };
  }

  private create(event: CityEvent): MarketStall[] {
    const featured = new Set(this.goodsForEvent?.(event) ?? []);
    const candidates = [...this.merchants()]
      .filter((merchant) => merchant.goods.length > 0)
      .sort(
        (a, b) =>
          featuredUnits(b, featured) - featuredUnits(a, featured) ||
          totalUnits(b) - totalUnits(a) ||
          a.businessId.localeCompare(b.businessId),
      );
    if (candidates.length === 0) return [];
    const wanted = Math.min(MAX_STALLS_PER_EVENT, candidates.length);
    const layout = this.layoutFor(event.venueId, wanted);
    if (layout.slots.length === 0) {
      this.refusals += 1;
      return [];
    }
    const open = OPEN.has(event.status);
    const count = Math.min(layout.slots.length, wanted);
    const stalls: MarketStall[] = [];
    for (let i = 0; i < count; i += 1) {
      const slot = layout.slots[i]!;
      const merchant = candidates[i]!;
      const goods = pickStallGoods(merchant, featured);
      if (goods.length === 0) continue;
      const stock: StallStock[] = goods.map((line) => {
        const units = stallUnits(line, featured);
        return { goodsId: line.goodsId, units, capacity: units };
      });
      const lead = stock[0]!;
      stalls.push({
        id: `${event.id}:stall-${String(i).padStart(2, "0")}`,
        eventId: event.id,
        venueId: event.venueId,
        name: `${event.name}摊位`,
        position: { x: slot.x, z: slot.z },
        rotation: slot.rotation,
        businessId: merchant.businessId,
        businessType: merchant.businessType,
        merchantResidentId: merchant.residentId,
        goodsId: lead.goodsId,
        goods: stock,
        inventoryId: merchant.inventoryId,
        units: stock.reduce((sum, line) => sum + line.units, 0),
        capacity: stock.reduce((sum, line) => sum + line.capacity, 0),
        isOpen: open,
      });
    }
    return stalls;
  }
}

/** A featured festival good is the reason the stall exists, so the shop commits it all. */
function stallUnits(goods: StallGoods, featured: ReadonlySet<string>): number {
  const share = featured.has(goods.goodsId) ? 1 : STALL_STOCK_SHARE;
  return Math.max(1, Math.min(STALL_STOCK_MAX, goods.units, Math.floor(goods.units * share)));
}

function totalUnits(merchant: StallMerchant): number {
  return merchant.goods.reduce((sum, goods) => sum + goods.units, 0);
}

function featuredUnits(merchant: StallMerchant, featured: ReadonlySet<string>): number {
  return merchant.goods
    .filter((goods) => featured.has(goods.goodsId))
    .reduce((sum, goods) => sum + goods.units, 0);
}

export const MAX_STALL_GOODS = 3;

/** Seasonal stalls lay out every featured good the shop actually holds, not just the biggest one. */
function pickStallGoods(merchant: StallMerchant, featured: ReadonlySet<string>): readonly StallGoods[] {
  if (featured.size > 0) {
    const matches = merchant.goods
      .filter((goods) => featured.has(goods.goodsId) && goods.units > 0)
      .sort((a, b) => b.units - a.units || a.goodsId.localeCompare(b.goodsId))
      .slice(0, MAX_STALL_GOODS);
    if (matches.length > 0) return matches;
  }
  return merchant.goods.length > 0 ? [merchant.goods[0]!] : [];
}
