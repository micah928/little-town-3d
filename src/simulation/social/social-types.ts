/**
 * Social layer vocabulary. Conversations are data, not animation: the pedestrian
 * renderer only reads `socialKind` to pick a talking pose.
 */
export type SocialKind = "family" | "neighbour" | "coworker" | "service" | "gathering";

export const SOCIAL_LABELS: Record<SocialKind, string> = {
  family: "家人闲谈",
  neighbour: "街坊寒暄",
  coworker: "同僚叙话",
  service: "店中接待",
  gathering: "聚坐清谈",
};

export interface SocialInteraction {
  id: string;
  kind: SocialKind;
  locationId: string;
  /** Sorted, so two runs of the same seed agree byte for byte. */
  participantIds: string[];
  /** Absolute simulated minute. */
  startMinute: number;
  endMinute: number;
}

export interface SocialSummary {
  active: number;
  participants: number;
  /** Cumulative counts since the system started. */
  started: number;
  finished: number;
  longestMinutes: number;
  /** Conversations currently running, by kind. */
  byKind: Record<SocialKind, number>;
  /** Every conversation formed since start, by kind. */
  totalByKind: Record<SocialKind, number>;
  /** Conversations formed in the last simulated hour. */
  recent: number;
}

export function emptySocialSummary(): SocialSummary {
  return {
    active: 0,
    participants: 0,
    started: 0,
    finished: 0,
    longestMinutes: 0,
    byKind: { family: 0, neighbour: 0, coworker: 0, service: 0, gathering: 0 },
    totalByKind: { family: 0, neighbour: 0, coworker: 0, service: 0, gathering: 0 },
    recent: 0,
  };
}
