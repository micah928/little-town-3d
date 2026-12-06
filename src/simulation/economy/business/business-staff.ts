import type { EconomyBusiness } from "./business-types";

/** Answers "is this resident physically at this building right now?" from stage-4 navigation. */
export interface StaffPresence {
  isAt(residentId: string, buildingId: string): boolean;
}

export function staffOnDuty(business: EconomyBusiness, presence: StaffPresence): boolean {
  return staffingLevel(business, presence) > 0;
}

export function staffingLevel(business: EconomyBusiness, presence: StaffPresence): number {
  let count = 0;
  for (const residentId of business.ownerResidentIds) {
    if (presence.isAt(residentId, business.buildingId)) count += 1;
  }
  for (const residentId of business.staffResidentIds) {
    if (presence.isAt(residentId, business.buildingId)) count += 1;
  }
  return count;
}

export function staffIds(business: EconomyBusiness): string[] {
  return [...business.ownerResidentIds, ...business.staffResidentIds];
}
