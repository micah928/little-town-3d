import type { Building, Storefront, TownWorld } from "../../world/types";
import type { HistoricalArchetype } from "../../data/styles/northern-song/architecture-config";
import { OCCUPATIONS_BY_ID } from "./occupation-definitions";
import type { Business, BusinessType, CivicWorkplaceType, Workplace } from "./business-types";
import type { DailyTimeInterval } from "./occupation-types";

const AT = (hour: number, minute = 0): number => hour * 60 + minute;

const OPENING_HOURS: Record<BusinessType, DailyTimeInterval> = {
  restaurant: { openMinute: AT(7), closeMinute: AT(21, 30) },
  teahouse: { openMinute: AT(6, 30), closeMinute: AT(21) },
  storefront: { openMinute: AT(7, 30), closeMinute: AT(19) },
  pharmacy: { openMinute: AT(7, 30), closeMinute: AT(18, 30) },
  inn: { openMinute: AT(6), closeMinute: AT(23) },
  workshop: { openMinute: AT(7, 30), closeMinute: AT(18) },
  warehouse: { openMinute: AT(6, 30), closeMinute: AT(18, 30) },
};

const BUSINESS_LABELS: Record<BusinessType, string> = {
  restaurant: "酒楼",
  teahouse: "茶坊",
  storefront: "店铺",
  pharmacy: "药铺",
  inn: "客店",
  workshop: "作坊",
  warehouse: "货栈",
};

/** Which posts a business of each type offers, in hiring order. */
const STAFF_SLOTS: Record<BusinessType, string[]> = {
  restaurant: ["restaurant-owner", "restaurant-cook", "restaurant-waiter", "restaurant-waiter"],
  teahouse: ["teahouse-owner", "teahouse-attendant", "teahouse-attendant"],
  storefront: ["shop-owner", "shop-assistant"],
  pharmacy: ["pharmacy-owner", "pharmacist", "physician"],
  inn: ["inn-keeper", "inn-attendant", "inn-attendant"],
  workshop: ["carpenter", "craftsman", "apprentice"],
  warehouse: ["warehouse-keeper", "carrier"],
};

const CIVIC_SLOTS: Record<CivicWorkplaceType, string[]> = {
  yamen: ["yamen-official", "yamen-clerk", "yamen-clerk"],
  school: ["teacher", "teacher"],
  temple: ["monk", "monk"],
};

/**
 * A city of a thousand people needs a bench of runners and a fuller temple; the
 * Stage 6 town keeps its original three-two-two roster so its acceptance runs
 * stay reproducible. The world config's housing policy is the switch.
 */
const CIVIC_SLOTS_GROWN: Record<CivicWorkplaceType, string[]> = {
  yamen: ["yamen-official", "yamen-clerk", "yamen-clerk", "yamen-runner", "yamen-runner", "yamen-runner"],
  school: ["teacher", "teacher", "teacher"],
  temple: ["monk", "monk", "monk"],
};

/** The post a busy shop hires again when its floor area needs more hands. */
const SERVICE_SLOT: Record<BusinessType, string> = {
  restaurant: "restaurant-waiter",
  teahouse: "teahouse-attendant",
  storefront: "shop-assistant",
  pharmacy: "pharmacist",
  inn: "inn-attendant",
  workshop: "apprentice",
  warehouse: "carrier",
};

/** Floor area that pays for one more hand, and the most a single shop adds. */
const EXTRA_ROOM = 70;
const EXTRA_FLOOR_AREA = 60;
const MAX_EXTRA_STAFF = 3;

/** A grand household keeps a steward and servants; it never trades. */
const ESTATE_SLOTS = ["estate-steward", "servant", "servant", "servant"];
const MAX_STREET_MARKETS = 10;

const CIVIC_HOURS: Record<CivicWorkplaceType, DailyTimeInterval> = {
  yamen: { openMinute: AT(7, 30), closeMinute: AT(18) },
  school: { openMinute: AT(7), closeMinute: AT(17) },
  temple: { openMinute: AT(5, 30), closeMinute: AT(19, 30) },
};

const ARCHETYPE_TO_BUSINESS: Partial<Record<HistoricalArchetype, BusinessType>> = {
  restaurant: "restaurant",
  teahouse: "teahouse",
  storefront: "storefront",
  pharmacy: "pharmacy",
  inn: "inn",
  workshop: "workshop",
  warehouse: "warehouse",
};

export interface BusinessGenerationResult {
  businesses: Business[];
  workplaces: Workplace[];
  /** Posts per workplace id, in hiring order. */
  slots: { workplaceId: string; occupationId: string }[];
}

/**
 * Turn the Stage 2.5 buildings and docks into operating entities. Only buildings
 * that actually exist in the world become businesses, so no post is invented.
 */
export function generateBusinesses(town: TownWorld): BusinessGenerationResult {
  // A Stage 7 world carries a housing policy; that is the only signal that this
  // is the grown city and its shops, estates and civic offices hire more people.
  const grown = town.config.population !== undefined;
  const shopsByBuilding = new Map<string, Storefront>();
  for (const shop of town.shops ?? []) shopsByBuilding.set(shop.buildingId, shop);

  const businesses: Business[] = [];
  const workplaces: Workplace[] = [];
  const slots: { workplaceId: string; occupationId: string }[] = [];

  const commercial = town.buildings
    .filter(
      (b) =>
        b.historical?.economyEnabled !== false &&
        ARCHETYPE_TO_BUSINESS[b.historical?.archetype ?? "house"] !== undefined
    )
    .sort((a, b) => a.id.localeCompare(b.id));

  for (const building of commercial) {
    const archetype = building.historical?.archetype as HistoricalArchetype;
    const type = ARCHETYPE_TO_BUSINESS[archetype];
    if (!type) continue;
    const shop = shopsByBuilding.get(building.id);
    const posts = staffSlotIds(type, shop, building, grown);
    const business: Business = {
      id: `biz-${building.id}`,
      buildingId: building.id,
      name: shop ? shop.board : `${businessLabel(type)}·${building.id.replace("building-", "")}`,
      type,
      ownerIds: [],
      employeeIds: [],
      openingHours: [OPENING_HOURS[type]],
      capacity: posts.length,
    };
    const workplace: Workplace = {
      id: `wp-${building.id}`,
      locationId: building.id,
      buildingId: building.id,
      type,
      capacity: business.capacity,
      staffIds: [],
      openingHours: business.openingHours,
    };
    businesses.push(business);
    workplaces.push(workplace);
    for (const occupationId of posts) {
      slots.push({ workplaceId: workplace.id, occupationId });
    }
  }

  // Civic buildings employ officials, teachers and monks, but they do not trade.
  const civicBuildings = town.buildings
    .filter((building) => {
      const archetype = building.historical?.archetype;
      return archetype === "yamen" || archetype === "school" || archetype === "temple";
    })
    .sort((a, b) => a.id.localeCompare(b.id));
  for (const building of civicBuildings) {
    const type = building.historical?.archetype as CivicWorkplaceType;
    const posts = (grown ? CIVIC_SLOTS_GROWN : CIVIC_SLOTS)[type];
    const workplace: Workplace = {
      id: `wp-${building.id}`,
      locationId: building.id,
      buildingId: building.id,
      type,
      capacity: posts.length,
      staffIds: [],
      openingHours: [CIVIC_HOURS[type]],
    };
    workplaces.push(workplace);
    for (const occupationId of posts) {
      slots.push({ workplaceId: workplace.id, occupationId });
    }
  }

  // A walled mansion keeps staff of its own: it is a workplace, not a shop.
  const estates = grown
    ? town.buildings
        .filter((building) => building.historical?.archetype === "courtyard-mansion")
        .sort((a, b) => a.id.localeCompare(b.id))
    : [];
  for (const building of estates) {
    const workplace: Workplace = {
      id: `wp-estate-${building.id}`,
      locationId: building.id,
      buildingId: building.id,
      type: "estate",
      capacity: ESTATE_SLOTS.length,
      staffIds: [],
      openingHours: [{ openMinute: AT(6, 30), closeMinute: AT(20) }],
    };
    workplaces.push(workplace);
    for (const occupationId of ESTATE_SLOTS) {
      slots.push({ workplaceId: workplace.id, occupationId });
    }
  }

  // Docks and warehouses are workplaces without a shopfront sign.
  const docks = [...(town.docks ?? [])].sort((a, b) => a.id.localeCompare(b.id));
  let boatBudget = docks.reduce((sum, dock) => sum + dock.boatCount, 0);
  for (const dock of docks) {
    // A small pier with no moored boat has no permanent post.
    if (dock.type === "small-pier" && dock.boatCount === 0) continue;
    const posts: string[] = [];
    if (boatBudget > 0) {
      posts.push("boat-owner");
      boatBudget--;
    }
    const crew = Math.min(dock.boatCount, 2);
    for (let i = 0; i < crew && boatBudget > 0; i++) {
      posts.push("boatman");
      boatBudget--;
    }
    if (dock.type === "cargo") {
      posts.push("dock-porter");
      if (grown) posts.push("dock-porter");
    }
    if (grown && dock.boatCount >= 3) posts.push("carrier");
    const workplace: Workplace = {
      id: `wp-${dock.id}`,
      locationId: dock.id,
      dockId: dock.id,
      type: "dock",
      capacity: Math.max(4, posts.length),
      staffIds: [],
      openingHours: [{ openMinute: AT(5, 30), closeMinute: AT(18) }],
    };
    workplaces.push(workplace);
    for (const occupationId of posts) {
      slots.push({ workplaceId: workplace.id, occupationId });
    }
  }

  // Street vending needs a real street. The small town keeps its one stall row on
  // the busiest market edge; the grown city puts a row on every market street.
  const marketRoads = town.roads.edges
    .filter((edge) => edge.streetClass === "market-main" || edge.streetClass === "bridge-approach")
    .sort((a, b) => a.id.localeCompare(b.id));
  if (grown) {
    for (const marketRoad of marketRoads.slice(0, MAX_STREET_MARKETS)) {
      const workplace: Workplace = {
        id: `wp-street-${marketRoad.id}`,
        locationId: marketRoad.id,
        type: "street",
        capacity: 2,
        staffIds: [],
        openingHours: [{ openMinute: AT(7), closeMinute: AT(17) }],
      };
      workplaces.push(workplace);
      slots.push({ workplaceId: workplace.id, occupationId: "peddler" });
      slots.push({ workplaceId: workplace.id, occupationId: "street-vendor" });
    }
  } else if (marketRoads.length > 0) {
    const workplace: Workplace = {
      id: "wp-street-market",
      locationId: marketRoads[0].id,
      type: "street",
      capacity: 3,
      staffIds: [],
      openingHours: [{ openMinute: AT(7), closeMinute: AT(17) }],
    };
    workplaces.push(workplace);
    slots.push({ workplaceId: workplace.id, occupationId: "peddler" });
    slots.push({ workplaceId: workplace.id, occupationId: "street-vendor" });
    slots.push({ workplaceId: workplace.id, occupationId: "peddler" });
  }

  return { businesses, workplaces, slots };
}

function businessLabel(type: BusinessType): string {
  return BUSINESS_LABELS[type];
}

/** Workshop signs decide whether the shop is a wood shop or a cart shop. */
function staffSlotIds(type: BusinessType, shop: Storefront | undefined, building: Building, grown: boolean): string[] {
  const base =
    type === "workshop"
      ? [shop?.mark === "车" ? "cartwright" : "carpenter", "craftsman", "apprentice"]
      : [...STAFF_SLOTS[type]];
  return grown ? [...base, ...extraStaffSlots(type, building)] : base;
}

/**
 * A two-storey, wide-fronted shop needs more hands than a single-room stall. The
 * extra posts are always servants of the trade, never a second owner.
 */
function extraStaffSlots(type: BusinessType, building: Building): string[] {
  const storeys = Math.max(1, building.floors ?? 1);
  const floorArea = building.footprintArea * storeys;
  const extra = Math.min(MAX_EXTRA_STAFF, Math.floor((floorArea - EXTRA_FLOOR_AREA) / EXTRA_ROOM));
  if (extra <= 0) return [];
  return Array.from({ length: extra }, () => SERVICE_SLOT[type]);
}

export function workplaceById(workplaces: Workplace[]): Map<string, Workplace> {
  return new Map(workplaces.map((w) => [w.id, w] as const));
}

/** Guard used by the assignment step: the post must exist before hiring. */
export function isValidPost(occupationId: string): boolean {
  return OCCUPATIONS_BY_ID.has(occupationId);
}
