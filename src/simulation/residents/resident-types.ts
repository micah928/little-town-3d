/** Life stage derived from an integer age; the only age buckets the sim uses. */
export type LifeStage = "child" | "adult" | "elder";

export const CHILD_MAX_AGE = 17;
export const ELDER_MIN_AGE = 60;

export function lifeStageForAge(age: number): LifeStage {
  if (age <= CHILD_MAX_AGE) return "child";
  if (age >= ELDER_MIN_AGE) return "elder";
  return "adult";
}

export interface ResidentProfile {
  /** Narrative role shown in the panel, e.g. 木匠 / 家庭照料者. */
  role: string;
  description: string;
  personalityTags: string[];
  /** Config key for a future character model; unused by the current renderer. */
  appearancePreset: string;
}

export interface Resident {
  id: string;
  name: string;
  age: number;
  lifeStage: LifeStage;
  householdId: string;
  homeBuildingId: string;
  /** Undefined for children, elders and adults without a post. */
  occupationId?: string;
  /** Building, dock or street the post occupies. */
  workplaceId?: string;
  scheduleId: string;
  profile: ResidentProfile;
}

/** Everything the generator needs to mint one person. */
export interface ResidentSeedInput {
  seed: string;
  /** Global, stable index within the town so ids never depend on call order. */
  index: number;
  householdId: string;
  homeBuildingId: string;
  age: number;
  /** Relation slot inside the household, used for the profile text. */
  role: "head" | "spouse" | "child" | "parent" | "sibling" | "relative" | "dependent";
}
