export type FreightKind = "grain" | "cloth" | "tea" | "salt" | "timber" | "porcelain" | "fish" | "firewood";

export interface FreightType {
  id: FreightKind;
  label: string;
  /** Bundle weight per unit, in hypothetical 宋制 石. */
  weightPerUnit: number;
  kind: "bulk" | "crate";
  colour: string;
}

export const FREIGHT_TYPES: FreightType[] = [
  { id: "grain", label: "漕粮", weightPerUnit: 1.2, kind: "bulk", colour: "#c8a96a" },
  { id: "cloth", label: "绢帛", weightPerUnit: 0.6, kind: "crate", colour: "#d8cfa8" },
  { id: "tea", label: "茶砖", weightPerUnit: 0.8, kind: "crate", colour: "#7a6a3a" },
  { id: "salt", label: "盐包", weightPerUnit: 1.1, kind: "bulk", colour: "#e2ded6" },
  { id: "timber", label: "木料", weightPerUnit: 1.8, kind: "bulk", colour: "#8a6a44" },
  { id: "porcelain", label: "瓷器", weightPerUnit: 0.5, kind: "crate", colour: "#a8b6b0" },
  { id: "fish", label: "鱼货", weightPerUnit: 0.7, kind: "crate", colour: "#7c8a90" },
  { id: "firewood", label: "柴薪", weightPerUnit: 0.9, kind: "bulk", colour: "#6d5a42" },
];

export function freightType(id: string): FreightType {
  return FREIGHT_TYPES.find((type) => type.id === id) ?? FREIGHT_TYPES[0]!;
}

export function freightLabel(id: string): string {
  return freightType(id).label;
}
