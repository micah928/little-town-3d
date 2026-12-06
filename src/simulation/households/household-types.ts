export type RelationToHead = "head" | "spouse" | "child" | "parent" | "sibling" | "relative" | "dependent";

export interface HouseholdMember {
  residentId: string;
  relationToHead: RelationToHead;
}

export interface Household {
  id: string;
  /** Display name, e.g. 李家. */
  name: string;
  homeBuildingId: string;
  members: HouseholdMember[];
  householdSize: number;
}

export const RELATION_LABELS: Record<RelationToHead, string> = {
  head: "家主",
  spouse: "配偶",
  child: "子女",
  parent: "父母",
  sibling: "兄弟姊妹",
  relative: "亲眷",
  dependent: "受养人",
};
