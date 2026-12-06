import type { CharacterPreset } from "../../simulation/pedestrians/pedestrian-types";

export type PedestrianHeadwear = "cap" | "bun" | "hat";

/**
 * Visual recipe for one preset. Lengths are multipliers on the 1.68 m adult rig
 * in pedestrian-parts.ts; colours are sRGB hex strings.
 */
export interface PedestrianPresetStyle {
  /** Uniform height multiplier. */
  height: number;
  /** Extra X/Z girth on top of height; porters and merchants read broader. */
  build: number;
  /** Extra head multiplier so children read as children, not small adults. */
  head: number;
  /** 直裰 main colour. */
  robe: string;
  /** 交领 inner collar band. */
  trim: string;
  /** 束腰 sash. */
  sash: string;
  /** 裤 leg colour. */
  trousers: string;
  shoes: string;
  skin: string;
  hair: string;
  headwear: PedestrianHeadwear;
  headwearColor: string;
  /** Local headwear scale on top of the head multiplier. */
  headwearScale: readonly [number, number, number];
  /** 挑夫 shoulder pole; only porters carry one. */
  burden: boolean;
}

/**
 * Northern-Song street cast: hemp robes, sashes, cloth shoes, soft caps and
 * topknots. No Qing queue and no opera headdress.
 */
export const PEDESTRIAN_PRESETS: Record<CharacterPreset, PedestrianPresetStyle> = {
  resident: {
    height: 1,
    build: 1,
    head: 1,
    robe: "#8E8A7C",
    trim: "#C3B79C",
    sash: "#6A5C48",
    trousers: "#6E6A5C",
    shoes: "#3B3831",
    skin: "#C9A183",
    hair: "#2C2823",
    headwear: "cap",
    headwearColor: "#3B3A35",
    headwearScale: [1.02, 1.05, 1.02],
    burden: false,
  },
  merchant: {
    height: 1.02,
    build: 1.08,
    head: 1.02,
    robe: "#A07C55",
    trim: "#CBBB9A",
    sash: "#6B4F38",
    trousers: "#7A6A52",
    shoes: "#3E372F",
    skin: "#C9A183",
    hair: "#2C2823",
    headwear: "cap",
    headwearColor: "#4A4038",
    headwearScale: [1.06, 1.1, 1.06],
    burden: false,
  },
  assistant: {
    height: 0.99,
    build: 0.97,
    head: 1,
    robe: "#7D8478",
    trim: "#BDB9A4",
    sash: "#585B4E",
    trousers: "#63685C",
    shoes: "#3B3831",
    skin: "#C9A183",
    hair: "#2C2823",
    headwear: "cap",
    headwearColor: "#3E3E38",
    headwearScale: [1, 1, 1],
    burden: false,
  },
  carpenter: {
    height: 1.03,
    build: 1.06,
    head: 1,
    robe: "#8A7454",
    trim: "#B7A98C",
    sash: "#5B4A36",
    trousers: "#5F5648",
    shoes: "#38332B",
    skin: "#C49C7E",
    hair: "#2C2823",
    headwear: "bun",
    headwearColor: "#2C2823",
    headwearScale: [0.5, 0.85, 0.5],
    burden: false,
  },
  boatman: {
    height: 1,
    build: 1.04,
    head: 1,
    robe: "#6E7C79",
    trim: "#B2B6A8",
    sash: "#4E5A55",
    trousers: "#5A615C",
    shoes: "#3A3D38",
    skin: "#BC9271",
    hair: "#2C2823",
    headwear: "hat",
    headwearColor: "#B99B63",
    headwearScale: [1.85, 1.35, 1.85],
    burden: false,
  },
  porter: {
    height: 0.99,
    build: 1.18,
    head: 1.01,
    robe: "#8A7256",
    trim: "#C0B092",
    sash: "#5C4A36",
    trousers: "#6A5C48",
    shoes: "#37322A",
    skin: "#BE9573",
    hair: "#2C2823",
    headwear: "cap",
    headwearColor: "#4A4238",
    headwearScale: [0.98, 0.95, 0.98],
    burden: true,
  },
  scholar: {
    height: 1.01,
    build: 0.95,
    head: 1.02,
    robe: "#4F5F6E",
    trim: "#C9C2A8",
    sash: "#33414C",
    trousers: "#4A545E",
    shoes: "#332F29",
    skin: "#C9A183",
    hair: "#2C2823",
    headwear: "cap",
    headwearColor: "#2F3A44",
    headwearScale: [1.04, 1.12, 1.04],
    burden: false,
  },
  monk: {
    height: 1,
    build: 1.02,
    head: 1.02,
    robe: "#8A6A3C",
    trim: "#D8C39A",
    sash: "#5A4632",
    trousers: "#6B563C",
    shoes: "#3A332A",
    skin: "#C9A183",
    hair: "#C9A183",
    headwear: "cap",
    headwearColor: "#C9A183",
    headwearScale: [0.98, 0.42, 0.98],
    burden: false,
  },
  child: {
    height: 0.6,
    build: 0.92,
    head: 1.18,
    robe: "#A8926E",
    trim: "#D2C4A6",
    sash: "#8A6F52",
    trousers: "#7C6C56",
    shoes: "#3E372F",
    skin: "#CFA886",
    hair: "#2C2823",
    headwear: "bun",
    headwearColor: "#2C2823",
    headwearScale: [0.55, 0.9, 0.55],
    burden: false,
  },
  elder: {
    height: 0.92,
    build: 0.97,
    head: 1.01,
    robe: "#8A8880",
    trim: "#C6C0AC",
    sash: "#5A574E",
    trousers: "#6A675C",
    shoes: "#3A3730",
    skin: "#C3A088",
    hair: "#4A453E",
    headwear: "cap",
    headwearColor: "#3A3833",
    headwearScale: [1, 1, 1],
    burden: false,
  },
};
