export type ActivityType =
  | "sleeping"
  | "waking"
  | "eating"
  | "working"
  | "shopping"
  | "socializing"
  | "resting"
  | "visiting"
  | "transporting_goods"
  | "selling"
  | "crafting"
  | "family_time"
  | "entertainment"
  | "praying"
  | "studying"
  | "idle";

export const ACTIVITY_LABELS: Record<ActivityType, string> = {
  sleeping: "睡眠",
  waking: "起居",
  eating: "用餐",
  working: "当值",
  shopping: "采买",
  socializing: "交往",
  resting: "歇息",
  visiting: "拜访",
  transporting_goods: "运货",
  selling: "经营",
  crafting: "制作",
  family_time: "家务",
  entertainment: "消遣",
  praying: "祈愿",
  studying: "就学",
  idle: "闲坐",
};

export function activityLabel(activity: ActivityType): string {
  return ACTIVITY_LABELS[activity] ?? activity;
}
