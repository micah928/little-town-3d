/** Coarse grouping used by the UI filters and the statistics panel. */
export type OccupationCategory =
  | "business"
  | "service"
  | "craft"
  | "water"
  | "civic"
  | "none";

export interface DailyTimeInterval {
  /** Minutes of day, [0, 1440). */
  openMinute: number;
  closeMinute: number;
}

export interface OccupationDefinition {
  id: string;
  name: string;
  category: OccupationCategory;
  suitableAge: { min: number; max: number };
  workHours: DailyTimeInterval;
  /** Building archetypes, "dock" or "street" that can host this post. */
  workplaceTypes: string[];
  dailyScheduleTemplateId: string;
}
