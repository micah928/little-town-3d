import type { Resident } from "../residents/resident-types";
import type { Household, HouseholdMember, RelationToHead } from "./household-types";

export interface RelationLink {
  residentId: string;
  /** How this resident addresses the link target, e.g. 父亲 / 长子. */
  label: string;
}

const LABEL_TO_TARGET: Record<RelationToHead, string> = {
  head: "家主",
  spouse: "配偶",
  child: "子女",
  parent: "父母",
  sibling: "兄弟姊妹",
  relative: "亲眷",
  dependent: "受养人",
};

/**
 * Derive the symmetric family graph: if A is B's spouse then B is A's spouse,
 * children point at parents and parents point back at their children.
 */
export function buildHouseholdRelations(
  households: Household[],
  residents: Resident[]
): Map<string, RelationLink[]> {
  const byId = new Map(residents.map((r) => [r.id, r] as const));
  const links = new Map<string, RelationLink[]>();
  const add = (from: string, to: string, label: string): void => {
    if (from === to) return;
    const list = links.get(from) ?? [];
    if (list.some((link) => link.residentId === to)) return;
    list.push({ residentId: to, label });
    links.set(from, list);
  };

  for (const household of households) {
    const head = household.members.find((m) => m.relationToHead === "head");
    const spouse = household.members.find((m) => m.relationToHead === "spouse");
    if (head && spouse) {
      add(head.residentId, spouse.residentId, "配偶");
      add(spouse.residentId, head.residentId, "配偶");
    }
    for (const member of household.members) {
      if (member === head) continue;
      if (member === spouse) continue;
      const target = byId.get(member.residentId);
      if (!target) continue;
      for (const parent of [head, spouse]) {
        if (!parent) continue;
        const parentResident = byId.get(parent.residentId);
        if (!parentResident) continue;
        if (member.relationToHead === "parent") {
          add(member.residentId, parent.residentId, "子女");
          add(parent.residentId, member.residentId, "父母");
        } else if (parentResident.age > target.age + 12) {
          add(member.residentId, parent.residentId, "父母");
          add(parent.residentId, member.residentId, member.relationToHead === "relative" ? "亲眷" : "子女");
        } else {
          add(member.residentId, parent.residentId, "亲眷");
          add(parent.residentId, member.residentId, "亲眷");
        }
      }
      for (const sibling of household.members) {
        if (sibling.residentId === member.residentId) continue;
        const siblingResident = byId.get(sibling.residentId);
        if (!siblingResident) continue;
        if (Math.abs(siblingResident.age - target.age) < 14) {
          add(member.residentId, sibling.residentId, "兄弟姊妹");
        }
      }
    }
  }
  return links;
}

export function relationLabelFor(member: HouseholdMember): string {
  return LABEL_TO_TARGET[member.relationToHead];
}
