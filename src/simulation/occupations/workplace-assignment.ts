import { seededRandom } from "../../core/random";
import { OCCUPATIONS_BY_ID } from "./occupation-definitions";
import type { Workplace } from "./business-types";
import type { Resident } from "../residents/resident-types";

export interface AssignmentInput {
  seed: string;
  residents: Resident[];
  workplaces: Workplace[];
  slots: { workplaceId: string; occupationId: string }[];
}

export interface AssignmentResult {
  residents: Resident[];
  workplaces: Workplace[];
  businesses: { id: string; ownerIds: string[]; employeeIds: string[] }[];
  employment: {
    employed: number;
    unemployedAdults: number;
    homemakers: number;
    unfilledSlots: number;
    slotsTotal: number;
  };
}

const OWNER_SUFFIX = "-owner";

/** Adults are hired in a stable shuffled order so no id depends on array order. */
function stableShuffle<T>(items: T[], seed: string): T[] {
  const rng = seededRandom(seed);
  const copy = [...items];
  for (let i = copy.length - 1> 0 ? copy.length - 1 : 0; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Fill every real post in the town, never inventing workplaces. Adults who do
 * not get a post stay at home or remain unemployed instead of being forced in.
 */
export function assignWorkplaces(input: AssignmentInput): AssignmentResult {
  const workplaces = input.workplaces.map((w) => ({ ...w, staffIds: [...w.staffIds] }));
  const byId = new Map(workplaces.map((w) => [w.id, w] as const));
  const adults = input.residents.filter((r) => r.lifeStage === "adult");
  const homemakerRng = seededRandom(`${input.seed}:homemaker`);
  const homemakerIds = new Set(
    adults.filter(() => homemakerRng() < 0.1).map((r) => r.id)
  );

  const candidates = stableShuffle(
    adults.filter((r) => !homemakerIds.has(r.id)),
    `${input.seed}:hiring-order`
  );

  // Group posts per workplace, then hire round by round: the first round gives
  // every shop and dock one worker before anybody is hired a second time.
  const postsByWorkplace = new Map<string, string[]>();
  for (const slot of input.slots) {
    const list = postsByWorkplace.get(slot.workplaceId) ?? [];
    list.push(slot.occupationId);
    postsByWorkplace.set(slot.workplaceId, list);
  }
  const rounds = Math.max(0, ...Array.from(postsByWorkplace.values(), (posts) => posts.length));
  const workplaceOrder = [...workplaces].sort(
    (a, b) => priorityOf(a.type) - priorityOf(b.type) || a.id.localeCompare(b.id)
  );

  const assigned = new Map<string, { occupationId: string; workplaceId: string }>();
  let cursor = 0;
  let unfilled = 0;
  const hire = (workplace: Workplace, occupationId: string): void => {
    const occupation = OCCUPATIONS_BY_ID.get(occupationId);
    if (!occupation || workplace.staffIds.length >= workplace.capacity) {
      unfilled++;
      return;
    }
    let picked: Resident | undefined;
    while (cursor < candidates.length) {
      const candidate = candidates[cursor];
      cursor++;
      if (assigned.has(candidate.id)) continue;
      if (candidate.age < occupation.suitableAge.min || candidate.age > occupation.suitableAge.max) continue;
      picked = candidate;
      break;
    }
    if (!picked) {
      unfilled++;
      return;
    }
    assigned.set(picked.id, { occupationId, workplaceId: workplace.id });
    workplace.staffIds.push(picked.id);
  };

  // A yamen, a school and a temple need their full complement: an empty
  // magistrate's bench is worse than a shop running with one assistant fewer.
  // Appoint the civic posts first, then let the shops hire round by round.
  const civicOrder = workplaceOrder.filter((workplace) => CIVIC_TYPES.has(workplace.type));
  for (const workplace of civicOrder) {
    for (const occupationId of postsByWorkplace.get(workplace.id) ?? []) hire(workplace, occupationId);
  }
  for (let round = 0; round < rounds; round++) {
    for (const workplace of workplaceOrder) {
      if (CIVIC_TYPES.has(workplace.type)) continue;
      const occupationId = postsByWorkplace.get(workplace.id)?.[round];
      if (occupationId) hire(workplace, occupationId);
    }
  }

  const residents = input.residents.map((resident) => {
    if (resident.lifeStage === "child") return { ...resident, occupationId: "child" };
    if (resident.lifeStage === "elder") return { ...resident, occupationId: "elder" };
    const post = assigned.get(resident.id);
    if (post) {
      return { ...resident, occupationId: post.occupationId, workplaceId: post.workplaceId };
    }
    if (homemakerIds.has(resident.id)) return { ...resident, occupationId: "homemaker" };
    return { ...resident, occupationId: "unemployed" };
  });

  const businesses = input.workplaces.map((workplace) => {
    const staff = byId.get(workplace.id)?.staffIds ?? [];
    const owners = staff.filter((id) => {
      const occupationId = assigned.get(id)?.occupationId;
      return occupationId ? occupationId.endsWith(OWNER_SUFFIX) : false;
    });
    return {
      id: workplace.id.replace(/^wp-/, "biz-"),
      ownerIds: owners,
      employeeIds: staff.filter((id) => !owners.includes(id)),
    };
  });

  const employed = residents.filter((r) => r.occupationId && !NON_WORKING.has(r.occupationId)).length;
  return {
    residents,
    workplaces,
    businesses,
    employment: {
      employed,
      unemployedAdults: residents.filter((r) => r.occupationId === "unemployed").length,
      homemakers: residents.filter((r) => r.occupationId === "homemaker").length,
      unfilledSlots: unfilled,
      slotsTotal: input.slots.length,
    },
  };
}

const NON_WORKING = new Set(["child", "elder", "homemaker", "unemployed"]);
const CIVIC_TYPES: ReadonlySet<Workplace["type"]> = new Set(["yamen", "school", "temple"]);

/** Shops hire first, then the waterfront, then street vending, then households. */
function priorityOf(type: Workplace["type"]): number {
  if (type === "dock") return 1;
  if (type === "street") return 2;
  if (type === "estate") return 3;
  return 0;
}
