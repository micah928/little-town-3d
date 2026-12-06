import { seededInt, seededRandom } from "../../core/random";
import type { ActivityType } from "../schedules/activity-types";
import { emptySocialSummary, type SocialInteraction, type SocialKind, type SocialSummary } from "./social-types";

/** One resident who is standing somewhere and could strike up a conversation. */
export interface SocialCandidate {
  residentId: string;
  locationId: string;
  activity: ActivityType;
  householdId: string;
  workplaceId?: string;
  lifeStage: "child" | "adult" | "elder";
  /** True when the resident is standing at the place they work (a shop hand, a monk). */
  atWorkplace: boolean;
}

export interface PublicSpaces {
  teahouses: readonly string[];
  restaurants: readonly string[];
  temples: readonly string[];
  marketRoads: readonly string[];
  parks: readonly string[];
}

export interface SocialDirectorInput {
  seed: string;
  spaces: PublicSpaces;
  /** Share of the standing crowd that may be talking at once. */
  maxActiveRatio?: number;
}

export interface SocialStep {
  started: SocialInteraction[];
  finished: SocialInteraction[];
}

const SCAN_MINUTES = 5;
const COOLDOWN_MINUTES = 45;
const PAIR_COOLDOWN_MINUTES = 180;
const MIN_TALK_MINUTES = 6;
const MAX_TALK_MINUTES = 18;
const MAX_TALKERS = 3;
const DEFAULT_ACTIVE_RATIO = 0.06;

/** Working, sleeping and travelling are not social moments; everything else can be. */
const SOCIAL_ACTIVITIES = new Set<ActivityType>([
  "socializing",
  "resting",
  "entertainment",
  "family_time",
  "eating",
  "shopping",
  "praying",
  "visiting",
  "idle",
]);

/**
 * Pairing rules for the crowd. It never moves anybody: a resident who is walking,
 * working or asleep is filtered out before the first roll, and a conversation
 * only records that the same two or three people are standing together.
 */
export class SocialDirector {
  private readonly seed: string;
  private readonly teahouses: Set<string>;
  private readonly restaurants: Set<string>;
  private readonly temples: Set<string>;
  private readonly parks: Set<string>;
  private readonly marketRoads: Set<string>;
  private readonly maxActiveRatio: number;
  private readonly active = new Map<string, SocialInteraction>();
  private readonly activeByResident = new Map<string, string>();
  private readonly cooldownUntil = new Map<string, number>();
  private readonly pairUntil = new Map<string, number>();
  private readonly recentStarts: number[] = [];
  private readonly totalByKind: Record<SocialKind, number> = {
    family: 0,
    neighbour: 0,
    coworker: 0,
    service: 0,
    gathering: 0,
  };
  private started = 0;
  private finished = 0;
  private longest = 0;
  private lastScan = Number.NEGATIVE_INFINITY;

  constructor(input: SocialDirectorInput) {
    this.seed = input.seed;
    this.teahouses = new Set(input.spaces.teahouses);
    this.restaurants = new Set(input.spaces.restaurants);
    this.temples = new Set(input.spaces.temples);
    this.parks = new Set(input.spaces.parks);
    this.marketRoads = new Set(input.spaces.marketRoads);
    this.maxActiveRatio = input.maxActiveRatio ?? DEFAULT_ACTIVE_RATIO;
  }

  /**
   * Expire finished conversations every call, and consider new ones every fifth
   * simulated minute. Returns what changed so the caller can clear its own view.
   */
  step(atMinute: number, candidates: readonly SocialCandidate[]): SocialStep {
    const finished: SocialInteraction[] = [];
    for (const interaction of [...this.active.values()]) {
      if (atMinute + 1e-9 >= interaction.endMinute) {
        this.release(interaction, atMinute);
        finished.push(interaction);
      }
    }
    const started: SocialInteraction[] = [];
    if (atMinute - this.lastScan < SCAN_MINUTES) return { started, finished };
    this.lastScan = atMinute;
    while (this.recentStarts.length > 0 && this.recentStarts[0] < atMinute - 60) this.recentStarts.shift();

    const cap = Math.max(4, Math.round(candidates.length * this.maxActiveRatio));
    if (this.active.size >= cap) return { started, finished };

    const groups = this.groupCandidates(candidates, atMinute);
    for (const locationId of [...groups.keys()].sort()) {
      if (this.active.size >= cap) break;
      const group = groups.get(locationId);
      if (!group || group.length < 2) continue;
      if (seededRandom(`${this.seed}:social:${atMinute}:${locationId}`)() > this.chanceFor(locationId)) continue;
      const kind = this.classify(group, locationId);
      const participants = this.chooseParticipants(group, kind, locationId, atMinute);
      if (participants.length < 2) continue;
      const minutes = seededInt(
        `${this.seed}:social-duration:${atMinute}:${locationId}`,
        MIN_TALK_MINUTES,
        MAX_TALK_MINUTES,
      );
      const interaction: SocialInteraction = {
        id: `social-${atMinute}-${locationId}`,
        kind,
        locationId,
        participantIds: participants.map((candidate) => candidate.residentId).sort(),
        startMinute: atMinute,
        endMinute: atMinute + minutes,
      };
      this.active.set(interaction.id, interaction);
      for (const residentId of interaction.participantIds) this.activeByResident.set(residentId, interaction.id);
      this.started += 1;
      this.totalByKind[kind] += 1;
      this.recentStarts.push(atMinute);
      started.push(interaction);
    }
    return { started, finished };
  }

  /** End the conversation a resident is in, e.g. because their next trip departed. */
  releaseResident(residentId: string, atMinute: number): SocialInteraction | null {
    const interactionId = this.activeByResident.get(residentId);
    if (!interactionId) return null;
    const interaction = this.active.get(interactionId);
    if (!interaction) return null;
    this.release(interaction, atMinute);
    return interaction;
  }

  kindOf(residentId: string): SocialKind | undefined {
    const interactionId = this.activeByResident.get(residentId);
    return interactionId ? this.active.get(interactionId)?.kind : undefined;
  }

  interactions(): SocialInteraction[] {
    return [...this.active.values()].sort((a, b) => a.id.localeCompare(b.id));
  }

  summary(atMinute: number): SocialSummary {
    const summary = emptySocialSummary();
    for (const interaction of this.active.values()) {
      summary.byKind[interaction.kind] += 1;
      summary.participants += interaction.participantIds.length;
    }
    summary.active = this.active.size;
    summary.started = this.started;
    summary.finished = this.finished;
    summary.longestMinutes = this.longest;
    summary.recent = this.recentStarts.filter((minute) => minute >= atMinute - 60).length;
    summary.totalByKind = { ...this.totalByKind };
    return summary;
  }

  clear(): void {
    this.active.clear();
    this.activeByResident.clear();
    this.cooldownUntil.clear();
    this.pairUntil.clear();
    this.recentStarts.length = 0;
  }

  private release(interaction: SocialInteraction, atMinute: number): void {
    for (const residentId of interaction.participantIds) {
      this.activeByResident.delete(residentId);
      this.cooldownUntil.set(residentId, atMinute + COOLDOWN_MINUTES);
    }
    for (let i = 0; i < interaction.participantIds.length; i++) {
      for (let j = i + 1; j < interaction.participantIds.length; j++) {
        this.pairUntil.set(pairKey(interaction.participantIds[i], interaction.participantIds[j]), atMinute + PAIR_COOLDOWN_MINUTES);
      }
    }
    this.active.delete(interaction.id);
    this.finished += 1;
    this.longest = Math.max(this.longest, interaction.endMinute - interaction.startMinute);
  }

  private groupCandidates(candidates: readonly SocialCandidate[], atMinute: number): Map<string, SocialCandidate[]> {
    const groups = new Map<string, SocialCandidate[]>();
    for (const candidate of candidates) {
      if (this.activeByResident.has(candidate.residentId)) continue;
      if ((this.cooldownUntil.get(candidate.residentId) ?? 0) > atMinute) continue;
      if (!SOCIAL_ACTIVITIES.has(candidate.activity)) continue;
      const list = groups.get(candidate.locationId);
      if (list) list.push(candidate);
      else groups.set(candidate.locationId, [candidate]);
    }
    return groups;
  }

  private chanceFor(locationId: string): number {
    if (this.teahouses.has(locationId) || this.restaurants.has(locationId)) return 0.5;
    if (this.temples.has(locationId)) return 0.32;
    if (this.parks.has(locationId)) return 0.28;
    if (this.marketRoads.has(locationId)) return 0.22;
    return 0.14;
  }

  private classify(group: readonly SocialCandidate[], locationId: string): SocialKind {
    if (hasPair(group, (a, b) => a.householdId === b.householdId)) return "family";
    const staff = group.filter((candidate) => candidate.atWorkplace);
    const guests = group.filter((candidate) => !candidate.atWorkplace);
    if (staff.length > 0 && guests.length > 0) return "service";
    if (hasPair(group, (a, b) => a.workplaceId !== undefined && a.workplaceId === b.workplaceId)) return "coworker";
    if (this.teahouses.has(locationId) || this.restaurants.has(locationId) || this.temples.has(locationId)) {
      return "gathering";
    }
    return "neighbour";
  }

  private chooseParticipants(
    group: readonly SocialCandidate[],
    kind: SocialKind,
    locationId: string,
    atMinute: number,
  ): SocialCandidate[] {
    const sorted = [...group].sort((a, b) => a.residentId.localeCompare(b.residentId));
    let chosen: SocialCandidate[] = [];
    if (kind === "family") {
      const byHousehold = new Map<string, SocialCandidate[]>();
      for (const candidate of sorted) {
        const list = byHousehold.get(candidate.householdId);
        if (list) list.push(candidate);
        else byHousehold.set(candidate.householdId, [candidate]);
      }
      for (const householdId of [...byHousehold.keys()].sort()) {
        const members = byHousehold.get(householdId) ?? [];
        if (members.length >= 2) {
          chosen = members.slice(0, MAX_TALKERS);
          break;
        }
      }
    } else if (kind === "service") {
      const staff = sorted.filter((candidate) => candidate.atWorkplace);
      const guests = sorted.filter((candidate) => !candidate.atWorkplace);
      if (staff.length > 0 && guests.length > 0) {
        const guest = guests[seededInt(`${this.seed}:guest:${atMinute}:${locationId}`, 0, guests.length - 1)];
        chosen = [staff[0], guest];
      }
    } else if (kind === "coworker") {
      const byWorkplace = new Map<string, SocialCandidate[]>();
      for (const candidate of sorted) {
        if (!candidate.workplaceId) continue;
        const list = byWorkplace.get(candidate.workplaceId);
        if (list) list.push(candidate);
        else byWorkplace.set(candidate.workplaceId, [candidate]);
      }
      for (const workplaceId of [...byWorkplace.keys()].sort()) {
        const members = byWorkplace.get(workplaceId) ?? [];
        if (members.length >= 2) {
          chosen = members.slice(0, 2);
          break;
        }
      }
    } else {
      const offset = seededInt(`${this.seed}:pair:${atMinute}:${locationId}`, 0, sorted.length - 1);
      chosen = [sorted[offset], sorted[(offset + 1) % sorted.length]];
    }
    if (chosen.length < 2) return [];
    for (let i = 0; i < chosen.length; i++) {
      for (let j = i + 1; j < chosen.length; j++) {
        if ((this.pairUntil.get(pairKey(chosen[i].residentId, chosen[j].residentId)) ?? 0) > atMinute) return [];
      }
    }
    return chosen;
  }
}

function hasPair<T>(items: readonly T[], predicate: (a: T, b: T) => boolean): boolean {
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (predicate(items[i], items[j])) return true;
    }
  }
  return false;
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}
