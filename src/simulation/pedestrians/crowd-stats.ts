import type { ActivitySummary } from "../activities/activity-director";
import type { ActivityType } from "../schedules/activity-types";
import type { SocialSummary } from "../social/social-types";
import type { PedestrianMovementState, PedestrianTransform } from "./pedestrian-types";

/**
 * The eleven numbers the Stage 7 brief asks for, plus the seat and
 * conversation counters they are read next to.
 *
 * Every field comes from a live walker or from the venue/social directors;
 * nothing here is inferred from the schedule alone. "Visible" stays out: only
 * the renderer knows which level of detail a resident was drawn at.
 */
export interface CrowdStats {
  total: number;
  moving: number;
  standing: number;
  /** Walkers stopped at the kerb, still ahead of their block. */
  waitingWalkers: number;
  /** Residents whose block has no place to go to yet (ActivityDirector phase). */
  waiting: number;
  atHome: number;
  atWork: number;
  visiting: number;
  travelling: number;
  byActivity: Partial<Record<ActivityType, number>>;
  venueSeats: number;
  venueSeated: number;
  conversations: number;
  conversationParticipants: number;
}

export function countMovement(
  transforms: readonly PedestrianTransform[],
): Record<PedestrianMovementState, number> {
  const tally: Record<PedestrianMovementState, number> = { walking: 0, standing: 0, waiting: 0 };
  for (const transform of transforms) tally[transform.movementState] += 1;
  return tally;
}

export function buildCrowdStats(
  summary: ActivitySummary,
  movement: Record<PedestrianMovementState, number>,
  social: SocialSummary,
): CrowdStats {
  return {
    total: summary.total,
    moving: movement.walking,
    standing: movement.standing,
    waitingWalkers: movement.waiting,
    waiting: summary.waiting,
    atHome: summary.atHome,
    atWork: summary.atWork,
    visiting: summary.visiting,
    travelling: summary.travelling,
    byActivity: { ...summary.byActivity },
    venueSeats: summary.venueSeats,
    venueSeated: summary.venueSeated,
    conversations: social.active,
    conversationParticipants: social.participants,
  };
}
