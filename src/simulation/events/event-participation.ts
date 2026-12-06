import { seededInt, seededRandom } from "../../core/random";
import type { LifeStage } from "../residents/resident-types";
import type { CityEventCategory } from "./event-types";

/**
 * Who works or watches at a city event. Duties come first; everyone else is a
 * volunteer who weighed the weather, the distance and their own day before
 * deciding to go.
 */
export type EventRole =
  | "organizer"
  | "vendor"
  | "performer"
  | "staff"
  | "resident"
  | "visitor"
  | "spectator"
  | "participant";

export const EVENT_ROLES: readonly EventRole[] = [
  "organizer",
  "vendor",
  "performer",
  "staff",
  "resident",
  "visitor",
  "spectator",
  "participant",
];

export interface ParticipationCandidate {
  residentId: string;
  householdId: string;
  lifeStage: LifeStage;
  /** Home gate, used only to weigh how far the walk is. */
  home: { x: number; z: number };
  /** Free to choose: not asleep, not at a committed job, school or delivery. */
  available: boolean;
  /** A role the city already owes this person (stall vendor, host, staff). */
  dutyRole?: EventRole;
}

export interface ParticipationOptions {
  seed: string;
  eventId: string;
  category: CityEventCategory;
  /** Where the event happens; distance is measured to here. */
  venue: { x: number; z: number };
  /** How many people the venue can hold at once. */
  capacity: number;
  /** Distinct places to stand (street nodes, spectator docks); defaults to one. */
  spots: number;
  durationMinutes?: number;
  /** Weather appeal 0..1 (outdoor appeal); scales the volunteer weight. */
  appeal?: number;
  maxParticipants?: number;
  capacityShare?: number;
  poolShare?: number;
  maxDistanceMetres?: number;
  performers?: number;
}

export interface EventParticipant {
  residentId: string;
  householdId: string;
  role: EventRole;
  /** Which gathering spot this household walks to. */
  spotIndex: number;
  /** Minutes after the start that this household leaves home. */
  arrivalOffsetMinutes: number;
}

export interface ParticipationGroup {
  groupId: string;
  residentIds: string[];
  spotIndex: number;
  arrivalOffsetMinutes: number;
}

export interface ParticipationPlan {
  eventId: string;
  capacity: number;
  /** The cap actually applied: venue share, pool share and the hard ceiling. */
  attendanceCap: number;
  considered: number;
  available: number;
  participants: EventParticipant[];
  groups: ParticipationGroup[];
  reason?: "no-spots" | "no-candidates" | "capacity";
}

const DEFAULT_MAX_PARTICIPANTS = 200;
const DEFAULT_CAPACITY_SHARE = 0.6;
const DEFAULT_POOL_SHARE = 0.28;
const DEFAULT_MAX_DISTANCE = 320;
const COMMITTED_ACTIVITIES = new Set(["sleeping", "working", "studying", "transporting_goods"]);

/** True when a schedule block is something a festival may interrupt. */
export function mayJoinFestival(activity: string): boolean {
  return !COMMITTED_ACTIVITIES.has(activity);
}

function voluntaryRole(category: CityEventCategory): EventRole {
  switch (category) {
    case "market":
    case "commercial":
      return "visitor";
    case "transport":
      return "spectator";
    case "festival":
    case "seasonal":
    case "religious":
    case "public":
      return "participant";
    default:
      return "resident";
  }
}

/**
 * Picks who goes to an event and how they get there in waves. Not everyone
 * joins: duties are seated first, volunteers are weighted by distance, weather,
 * age and a seeded preference, and the whole crowd is capped by what the venue
 * can hold and by a share of the people actually free that hour.
 */
export function planParticipation(input: ParticipationOptions, candidates: readonly ParticipationCandidate[]): ParticipationPlan {
  const seed = input.seed;
  const spots = Math.max(1, Math.round(input.spots));
  const maxDistance = Math.max(20, input.maxDistanceMetres ?? DEFAULT_MAX_DISTANCE);
  const appeal = Math.max(0, Math.min(1, input.appeal ?? 1));
  const considered = candidates.length;

  const scored: { candidate: ParticipationCandidate; weight: number; duty: boolean }[] = [];
  let available = 0;
  for (const candidate of candidates) {
    const distance = Math.hypot(candidate.home.x - input.venue.x, candidate.home.z - input.venue.z);
    const duty = candidate.dutyRole !== undefined;
    if (!duty) {
      if (!candidate.available) continue;
      if (distance > maxDistance) continue;
      available += 1;
    }
    const random = seededRandom(`${seed}:event-pick:${input.eventId}:${candidate.residentId}`);
    let weight = 0.55 + random() * 0.9;
    if (candidate.lifeStage === "child") weight *= 0.75;
    if (candidate.lifeStage === "elder") weight *= 0.7;
    weight *= 1 + 0.7 * (1 - Math.min(1, distance / maxDistance));
    weight *= 0.6 + 0.4 * appeal;
    if (duty) weight += 4;
    scored.push({ candidate, weight, duty });
  }

  const poolShare = input.poolShare ?? DEFAULT_POOL_SHARE;
  const attendanceCap = Math.min(
    Math.max(0, Math.round(input.maxParticipants ?? DEFAULT_MAX_PARTICIPANTS)),
    Math.max(0, Math.round(input.capacity * (input.capacityShare ?? DEFAULT_CAPACITY_SHARE))),
    Math.max(0, Math.ceil(available * poolShare)),
  );

  scored.sort((a, b) => (b.weight - a.weight) || a.candidate.residentId.localeCompare(b.candidate.residentId));
  const duties = scored.filter((entry) => entry.duty);
  const volunteers = scored.filter((entry) => !entry.duty);
  const chosen = [...duties];
  const room = Math.max(0, attendanceCap - chosen.length);
  for (const entry of volunteers.slice(0, room)) chosen.push(entry);

  if (chosen.length === 0) {
    const reason: ParticipationPlan["reason"] = spots <= 0 ? "no-spots" : available === 0 ? "no-candidates" : "capacity";
    return { eventId: input.eventId, capacity: input.capacity, attendanceCap, considered, available, participants: [], groups: [], reason };
  }

  const performers = new Set<string>();
  const performerCount = Math.max(0, Math.round(input.performers ?? 2));
  for (const entry of chosen) {
    if (performers.size >= performerCount) break;
    if (entry.duty || entry.candidate.lifeStage !== "adult") continue;
    performers.add(entry.candidate.residentId);
  }

  const baseRole = voluntaryRole(input.category);
  const byHousehold = new Map<string, { memberIds: string[]; roles: Map<string, EventRole> }>();
  for (const entry of chosen) {
    const role = entry.candidate.dutyRole ?? (performers.has(entry.candidate.residentId) ? "performer" : baseRole);
    const group = byHousehold.get(entry.candidate.householdId) ?? { memberIds: [], roles: new Map<string, EventRole>() };
    group.memberIds.push(entry.candidate.residentId);
    group.roles.set(entry.candidate.residentId, role);
    byHousehold.set(entry.candidate.householdId, group);
  }

  const groupIds = [...byHousehold.keys()].sort();
  const waves = Math.min(6, groupIds.length);
  const spread = Math.max(6, Math.round((input.durationMinutes ?? 240) * 0.12));
  const perWave = Math.max(1, Math.ceil(groupIds.length / Math.max(1, waves)));
  const groups: ParticipationGroup[] = [];
  const participants: EventParticipant[] = [];
  groupIds.forEach((groupId, index) => {
    const group = byHousehold.get(groupId)!;
    const wave = Math.floor(index / perWave);
    const jitter = seededInt(`${seed}:event-wave:${input.eventId}:${groupId}`, 0, 3);
    const arrivalOffsetMinutes = Math.min(spread, Math.round((wave * spread) / Math.max(1, waves - 1)) + jitter);
    const spotIndex = seededInt(`${seed}:event-spot:${input.eventId}:${groupId}`, 0, spots - 1);
    const memberIds = [...group.memberIds].sort();
    groups.push({ groupId, residentIds: memberIds, spotIndex, arrivalOffsetMinutes });
    for (const residentId of memberIds) {
      participants.push({
        residentId,
        householdId: groupId,
        role: group.roles.get(residentId) ?? baseRole,
        spotIndex,
        arrivalOffsetMinutes,
      });
    }
  });

  return { eventId: input.eventId, capacity: input.capacity, attendanceCap, considered, available, participants, groups };
}
