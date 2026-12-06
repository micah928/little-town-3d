import type { NavSection } from "./ui-shell-store";
import { NAV_LABELS } from "../labels/bianjing-labels";

export interface NavEntry {
  id: NavSection;
  label: string;
  /** One-line explanation used as the button title. */
  hint: string;
  /** Line-icon name, resolved by <NavIcon />. */
  icon: string;
  /** Traditional ordinal (甲乙丙…), shown before the label as the section marker. */
  ordinal: string;
}

/** Nine sections, ordered from the city as a whole down to its drawing layers. */
export const NAV_SECTIONS: readonly NavEntry[] = [
  { id: "overview", label: NAV_LABELS.overview, hint: "城郭规模、坊市布局、营造规制与重新生成", icon: "city", ordinal: "甲" },
  { id: "buildings", label: NAV_LABELS.buildings, hint: "屋宇形制、院落组团与临河界面", icon: "building", ordinal: "乙" },
  { id: "residents", label: NAV_LABELS.residents, hint: "户口、家门、营生与一日行程", icon: "resident", ordinal: "丙" },
  { id: "economy", label: NAV_LABELS.economy, hint: "铺户货殖、物价、仓廪与往来账目", icon: "coin", ordinal: "丁" },
  { id: "transport", label: NAV_LABELS.transport, hint: "舟车漕运、码头泊位与桥梁净空", icon: "boat", ordinal: "戊" },
  { id: "events", label: NAV_LABELS.events, hint: "岁时节令、庆典进程与城中动静", icon: "flag", ordinal: "己" },
  { id: "environment", label: NAV_LABELS.environment, hint: "天时物候、四时景色与舆图图层", icon: "weather", ordinal: "庚" },
  { id: "venues", label: NAV_LABELS.venues, hint: "园林景致、铺装植被与街市陈设", icon: "garden", ordinal: "辛" },
  { id: "analysis", label: NAV_LABELS.analysis, hint: "人流、货殖与城郭结构的叠图", icon: "chart", ordinal: "壬" },
];

export function navEntry(section: NavSection): NavEntry {
  return NAV_SECTIONS.find((entry) => entry.id === section) ?? NAV_SECTIONS[0];
}
