import { seededInt, seededRandom } from "../../core/random";

export interface VisitSpot {
  locationId: string;
  nodeId: string;
  position: { x: number; z: number };
}

export interface HouseholdVisitCandidate {
  householdId: string;
  spot: VisitSpot;
  available: boolean;
  /** A household with no adult or elder cannot host a New Year call. */
  hasAdult: boolean;
  duty: boolean;
}

export interface HouseholdVisitAssignment {
  guestHouseholdId: string;
  hostHouseholdId: string;
  /** Index into the combined [venue spots, host spots] array. */
  spotIndex: number;
}

export interface HouseholdVisitPlan {
  hostHouseholds: string[];
  hostSpots: VisitSpot[];
  assignments: HouseholdVisitAssignment[];
}

export interface HouseholdVisitInput {
  seed: string;
  eventId: string;
  venueSpotCount: number;
  guestHouseholds: readonly string[];
  households: readonly HouseholdVisitCandidate[];
}

/**
 * Pairs visiting households with households that stay home to receive them.
 * Deterministic in seed + event id; the caller still moves people through the
 * ordinary walk network.
 */
export function planHouseholdVisits(input: HouseholdVisitInput): HouseholdVisitPlan | null {
  const guests = [...new Set(input.guestHouseholds)].sort();
  if (guests.length === 0) return null;
  const guestSet = new Set(guests);
  const hosts = input.households
    .filter((household) => household.available && household.hasAdult && !household.duty && !guestSet.has(household.householdId))
    .slice()
    .sort((a, b) => a.householdId.localeCompare(b.householdId));
  if (hosts.length === 0) return null;

  const random = seededRandom(`${input.seed}:visit-order:${input.eventId}`);
  const ranked = hosts
    .map((household) => ({ household, key: random() }))
    .sort((a, b) => a.key - b.key || a.household.householdId.localeCompare(b.household.householdId));
  const wanted = Math.max(1, Math.min(ranked.length, Math.ceil(guests.length * 0.6)));
  const chosen: typeof ranked = [];
  const usedSpots = new Set<string>();
  for (const entry of ranked) {
    if (chosen.length >= wanted) break;
    if (usedSpots.has(entry.household.spot.locationId)) continue;
    usedSpots.add(entry.household.spot.locationId);
    chosen.push(entry);
  }
  if (chosen.length === 0) return null;

  const hostHouseholds = chosen.map((entry) => entry.household.householdId);
  const hostSpots = chosen.map((entry) => entry.household.spot);
  const assignments: HouseholdVisitAssignment[] = [];
  guests.forEach((guestHouseholdId) => {
    let hostIndex = seededInt(`${input.seed}:visit-host:${input.eventId}:${guestHouseholdId}`, 0, chosen.length - 1);
    if (chosen[hostIndex]!.household.householdId === guestHouseholdId) hostIndex = (hostIndex + 1) % chosen.length;
    assignments.push({
      guestHouseholdId,
      hostHouseholdId: hostHouseholds[hostIndex]!,
      spotIndex: input.venueSpotCount + hostIndex,
    });
  });
  return { hostHouseholds, hostSpots, assignments };
}
