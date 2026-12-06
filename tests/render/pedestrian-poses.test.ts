import { describe, expect, it } from "vitest";
import { ACTIVITY_LABELS, type ActivityType } from "../../src/simulation/schedules/activity-types";
import {
  PEDESTRIAN_POSES,
  PEDESTRIAN_POSE_IDS,
  blendPose,
  poseForActivity,
  poseForTransform,
} from "../../src/render/people/pedestrian-poses";
import type { PedestrianTransform } from "../../src/simulation/pedestrians/pedestrian-types";

const ACTIVITIES = Object.keys(ACTIVITY_LABELS) as ActivityType[];

function transform(patch: Partial<PedestrianTransform>): PedestrianTransform {
  return {
    residentId: "res-0000",
    position: { x: 0, y: 0, z: 0 },
    rotation: 0,
    velocity: 0,
    walking: false,
    animationPhase: 0,
    movementState: "standing",
    characterPreset: "resident",
    ...patch,
  };
}

describe("pedestrian poses", () => {
  it("offers the ordinary actions plus the festival behaviours the brief asks for", () => {
    expect(PEDESTRIAN_POSE_IDS).toHaveLength(21);
    expect(new Set(PEDESTRIAN_POSE_IDS).size).toBe(21);
    for (const id of PEDESTRIAN_POSE_IDS) expect(PEDESTRIAN_POSES[id]).toBeDefined();
  });

  it("answers every schedule activity with a real pose", () => {
    expect(ACTIVITIES).toHaveLength(16);
    for (const activity of ACTIVITIES) {
      const pose = poseForActivity(activity, "resident");
      expect(PEDESTRIAN_POSES[pose]).toBeDefined();
    }
  });

  it("lets walking win over whatever the schedule block says", () => {
    for (const activity of ACTIVITIES) {
      expect(poseForActivity(activity, "resident", true)).toBe("walk");
    }
    expect(poseForActivity("transporting_goods", "porter", true)).toBe("carry");
  });

  it("specialises a few trades without changing their activity", () => {
    expect(poseForActivity("working", "scholar")).toBe("teach");
    expect(poseForActivity("praying", "monk")).toBe("bow");
    expect(poseForActivity("studying", "child")).toBe("study");
    expect(poseForActivity("working", "carpenter")).toBe("work");
  });

  it("turns a conversation into talking, and a bare stroll into a greeting", () => {
    expect(poseForActivity("socializing", "resident", false, "family")).toBe("talk");
    expect(poseForActivity("socializing", "resident", false)).toBe("greet");
    expect(poseForActivity(undefined, "resident", false, "neighbour")).toBe("talk");
    expect(poseForActivity(undefined, "resident")).toBe("idle");
  });

  it("reads the pose straight off a transform", () => {
    expect(poseForTransform(transform({ activity: "praying" }))).toBe("pray");
    expect(poseForTransform(transform({ activity: "eating" }))).toBe("eat");
    expect(poseForTransform(transform({ walking: true }))).toBe("walk");
    expect(poseForTransform(transform({ activity: "entertainment", festivalActivity: "lantern-watch" }))).toBe("lantern-view");
    expect(poseForTransform(transform({ activity: "family_time", festivalActivity: "moon-watch" }))).toBe("moon-view");
    expect(poseForTransform(transform({ activity: "entertainment", festivalActivity: "dragon-boat-watch" }))).toBe("cheer");
    expect(poseForTransform(transform({ activity: "family_time", festivalActivity: "family-reunion" }))).toBe("reunion");
    expect(poseForTransform(transform({ activity: "crafting", festivalActivity: "qixi-wish" }))).toBe("craft-sit");
    expect(poseForTransform(transform({ activity: "praying", festivalActivity: "ghost-lantern" }))).toBe("river-lantern");
    expect(poseForTransform(transform({ activity: "visiting", festivalActivity: "new-year-visit" }))).toBe("greet");
  });

  it("crossfades between two poses without leaving the rig", () => {
    const from = PEDESTRIAN_POSES.sit;
    const to = PEDESTRIAN_POSES.walk;
    expect(blendPose(from, to, 0)).toEqual(from);
    expect(blendPose(from, to, 1)).toEqual(to);
    const half = blendPose(from, to, 0.5);
    expect(half.legFold).toBeCloseTo((from.legFold + to.legFold) / 2, 6);
    expect(half.stride).toBeCloseTo(0.5, 6);
    expect(blendPose(from, to, 2)).toEqual(to);
    expect(blendPose(from, to, -1)).toEqual(from);
  });
});