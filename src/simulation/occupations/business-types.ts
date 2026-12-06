import type { DailyTimeInterval } from "./occupation-types";

export type BusinessType =
  | "restaurant"
  | "teahouse"
  | "storefront"
  | "pharmacy"
  | "inn"
  | "workshop"
  | "warehouse";

/** Public institutions: they employ people but do not trade goods. */
export type CivicWorkplaceType = "yamen" | "school" | "temple";

/** A large household that keeps servants. It hires but never trades. */
export type EstateWorkplaceType = "estate";

/** A shop as an operating entity: who owns it, who works there, when it opens. */
export interface Business {
  id: string;
  buildingId: string;
  name: string;
  type: BusinessType;
  ownerIds: string[];
  employeeIds: string[];
  openingHours: DailyTimeInterval[];
  capacity: number;
}

export interface Workplace {
  id: string;
  /** building id, dock id or street edge id the post occupies. */
  locationId: string;
  buildingId?: string;
  dockId?: string;
  type: BusinessType | "dock" | "street" | CivicWorkplaceType | EstateWorkplaceType;
  capacity: number;
  staffIds: string[];
  openingHours: DailyTimeInterval[];
}

export type BusinessOpeningStatus = "closed" | "open" | "paused" | "closing";

export function openingStatus(hours: DailyTimeInterval[], minuteOfDay: number, paused = false): BusinessOpeningStatus {
  if (paused) return "paused";
  const open = isOpenAt(hours, minuteOfDay);
  if (open) return "open";
  const closesSoon = hours.some((h) => minuteOfDay < h.openMinute && h.openMinute - minuteOfDay <= 30);
  return closesSoon ? "closing" : "closed";
}

export function isOpenAt(hours: DailyTimeInterval[], minuteOfDay: number): boolean {
  return hours.some((h) => minuteOfDay >= h.openMinute && minuteOfDay < h.closeMinute);
}
