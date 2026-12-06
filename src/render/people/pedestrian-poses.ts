import type { ActivityType } from "../../simulation/schedules/activity-types";
import type { CharacterPreset, PedestrianTransform } from "../../simulation/pedestrians/pedestrian-types";
import type { SocialKind } from "../../simulation/social/social-types";
import type { FestivalActivityKind } from "../../simulation/events/festival-activity";

/**
 * The brief asks for a fifteen-action library. Every pose is a small offset
 * from the bind pose, so the renderer can crossfade between any two of them
 * without a second geometry or a skeleton.
 */
export type PedestrianPoseId =
  | "idle"
  | "walk"
  | "carry"
  | "work"
  | "sit"
  | "talk"
  | "eat"
  | "inspect"
  | "wait"
  | "greet"
  | "teach"
  | "study"
  | "pray"
  | "bow"
  | "rest"
  | "lantern-view"
  | "moon-view"
  | "cheer"
  | "reunion"
  | "craft-sit"
  | "river-lantern";

export const PEDESTRIAN_POSE_IDS: readonly PedestrianPoseId[] = [
  "idle",
  "walk",
  "carry",
  "work",
  "sit",
  "talk",
  "eat",
  "inspect",
  "wait",
  "greet",
  "teach",
  "study",
  "pray",
  "bow",
  "rest",
  "lantern-view",
  "moon-view",
  "cheer",
  "reunion",
  "craft-sit",
  "river-lantern",
];

export interface PedestrianPose {
  /** Extra hip rotation, radians; positive folds the leg forward. */
  legFold: number;
  /** Extra shoulder rotation, radians; negative lifts the arms forward. */
  armFold: number;
  /** Arm spread away from the body, radians. */
  armSpread: number;
  /** Forward lean of the whole rig, radians. */
  lean: number;
  /** Vertical drop of the rig, metres (sitting and resting shorten the stance). */
  drop: number;
  /** Head pitch, radians; positive looks down. */
  headPitch: number;
  /** Multiplier on the walk-cycle swing: 0 holds the stride, 1 walks normally. */
  stride: number;
}

export const PEDESTRIAN_POSES: Record<PedestrianPoseId, PedestrianPose> = {
  idle: { legFold: 0, armFold: 0.05, armSpread: 0, lean: 0.02, drop: 0, headPitch: 0, stride: 0 },
  walk: { legFold: 0, armFold: 0, armSpread: 0, lean: 0, drop: 0, headPitch: 0, stride: 1 },
  carry: { legFold: 0, armFold: -1.15, armSpread: 0.12, lean: 0.08, drop: 0, headPitch: 0, stride: 1 },
  work: { legFold: 0, armFold: -1, armSpread: 0.2, lean: 0.22, drop: 0, headPitch: 0.12, stride: 0 },
  sit: { legFold: 1.35, armFold: -0.35, armSpread: 0, lean: 0.05, drop: 0.42, headPitch: 0, stride: 0 },
  talk: { legFold: 0, armFold: -0.55, armSpread: 0.18, lean: 0, drop: 0, headPitch: -0.05, stride: 0 },
  eat: { legFold: 0, armFold: -1.25, armSpread: -0.05, lean: 0.04, drop: 0, headPitch: 0.12, stride: 0 },
  inspect: { legFold: 0, armFold: -0.95, armSpread: 0.1, lean: 0.18, drop: 0, headPitch: 0.18, stride: 0 },
  wait: { legFold: 0, armFold: 0.08, armSpread: 0, lean: -0.03, drop: 0, headPitch: 0, stride: 0 },
  greet: { legFold: 0, armFold: -1.5, armSpread: 0.35, lean: 0, drop: 0, headPitch: -0.08, stride: 0 },
  teach: { legFold: 0, armFold: -1.25, armSpread: 0.45, lean: 0.02, drop: 0, headPitch: -0.04, stride: 0 },
  study: { legFold: 0, armFold: -1.1, armSpread: 0.05, lean: 0.3, drop: 0, headPitch: 0.35, stride: 0 },
  pray: { legFold: 0, armFold: -0.9, armSpread: -0.25, lean: 0.1, drop: 0, headPitch: 0.4, stride: 0 },
  bow: { legFold: 0, armFold: -0.35, armSpread: 0, lean: 0.55, drop: 0, headPitch: 0.35, stride: 0 },
  rest: { legFold: 1.5, armFold: 0.1, armSpread: 0, lean: 0.06, drop: 0.46, headPitch: 0.25, stride: 0 },
  "lantern-view": { legFold: 0, armFold: -1.35, armSpread: 0.18, lean: -0.04, drop: 0, headPitch: -0.32, stride: 0 },
  "moon-view": { legFold: 1.2, armFold: -0.25, armSpread: 0.05, lean: 0.03, drop: 0.3, headPitch: -0.42, stride: 0 },
  cheer: { legFold: 0, armFold: -2.1, armSpread: 0.55, lean: -0.02, drop: 0, headPitch: -0.08, stride: 0 },
  reunion: { legFold: 1.25, armFold: -0.9, armSpread: 0.05, lean: 0.05, drop: 0.35, headPitch: 0.02, stride: 0 },
  "craft-sit": { legFold: 1.3, armFold: -1.2, armSpread: 0.05, lean: 0.18, drop: 0.3, headPitch: 0.4, stride: 0 },
  "river-lantern": { legFold: 0.4, armFold: -0.95, armSpread: -0.1, lean: 0.4, drop: 0.12, headPitch: 0.25, stride: 0 },
};

const FESTIVAL_POSES: Record<FestivalActivityKind, PedestrianPoseId> = {
  "family-reunion": "reunion",
  "new-year-visit": "greet",
  "lantern-watch": "lantern-view",
  "dragon-boat-prepare": "craft-sit",
  "dragon-boat-watch": "cheer",
  "moon-watch": "moon-view",
  "spring-outing": "inspect",
  "qixi-wish": "craft-sit",
  "ghost-lantern": "river-lantern",
  "double-ninth-climb": "inspect",
  "winter-solstice-visit": "greet",
};

const ACTIVITY_POSES: Partial<Record<ActivityType, PedestrianPoseId>> = {
  sleeping: "rest",
  waking: "idle",
  eating: "eat",
  working: "work",
  shopping: "inspect",
  socializing: "talk",
  resting: "sit",
  visiting: "greet",
  transporting_goods: "carry",
  selling: "talk",
  crafting: "work",
  family_time: "talk",
  entertainment: "sit",
  praying: "pray",
  studying: "study",
  idle: "idle",
};

/**
 * Which of the fifteen poses a resident holds right now. Walking always wins —
 * a shopkeeper crossing the street swings his arms, he does not mime selling —
 * and the preset can specialise an activity (a teacher at work teaches, a monk
 * in prayer bows).
 */
export function poseForActivity(
  activity: ActivityType | undefined,
  preset: CharacterPreset = "resident",
  walking = false,
  socialKind?: SocialKind,
  festivalActivity?: FestivalActivityKind
): PedestrianPoseId {
  if (walking) return preset === "porter" ? "carry" : "walk";
  if (festivalActivity && FESTIVAL_POSES[festivalActivity]) return FESTIVAL_POSES[festivalActivity];
  if (activity === "working" && preset === "scholar") return "teach";
  if (activity === "praying" && preset === "monk") return "bow";
  if (activity === "socializing" && !socialKind) return "greet";
  if (activity && ACTIVITY_POSES[activity]) return ACTIVITY_POSES[activity] as PedestrianPoseId;
  return socialKind ? "talk" : "idle";
}

export function poseForTransform(transform: PedestrianTransform): PedestrianPoseId {
  return poseForActivity(
    transform.activity,
    transform.characterPreset,
    transform.walking,
    transform.socialKind,
    transform.festivalActivity
  );
}

export function blendPose(from: PedestrianPose, to: PedestrianPose, t: number): PedestrianPose {
  const k = Math.min(Math.max(t, 0), 1);
  if (k <= 0) return { ...from };
  if (k >= 1) return { ...to };
  const mix = (a: number, b: number): number => a + (b - a) * k;
  return {
    legFold: mix(from.legFold, to.legFold),
    armFold: mix(from.armFold, to.armFold),
    armSpread: mix(from.armSpread, to.armSpread),
    lean: mix(from.lean, to.lean),
    drop: mix(from.drop, to.drop),
    headPitch: mix(from.headPitch, to.headPitch),
    stride: mix(from.stride, to.stride),
  };
}