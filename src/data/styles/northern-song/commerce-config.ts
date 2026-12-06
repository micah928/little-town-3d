/** Shop signage vocabulary. Original names are simulation fiction, not historical restorations. */
export interface SignageEntry {
  /** Short character mark shown on the hanging banner. */
  mark: string;
  /** Horizontal board text. */
  board: string;
  archetypes: string[];
  kind: "wine" | "tea" | "medicine" | "cloth" | "incense" | "inn" | "food" | "grocery" | "workshop";
}

export const SIGNAGE_ENTRIES: SignageEntry[] = [
  { mark: "酒", board: "孙家酒楼", archetypes: ["restaurant"], kind: "wine" },
  { mark: "酒", board: "汴河酒肆", archetypes: ["restaurant", "teahouse"], kind: "wine" },
  { mark: "茶", board: "同春茶坊", archetypes: ["teahouse", "restaurant"], kind: "tea" },
  { mark: "茶", board: "临水茶坊", archetypes: ["teahouse"], kind: "tea" },
  { mark: "药", board: "济安药铺", archetypes: ["pharmacy"], kind: "medicine" },
  { mark: "布", board: "兴记布庄", archetypes: ["storefront"], kind: "cloth" },
  { mark: "香", board: "永乐香铺", archetypes: ["storefront"], kind: "incense" },
  { mark: "客", board: "汴京客店", archetypes: ["inn"], kind: "inn" },
  { mark: "食", board: "张家食店", archetypes: ["storefront", "teahouse"], kind: "food" },
  { mark: "杂", board: "王家杂货", archetypes: ["storefront"], kind: "grocery" },
  { mark: "车", board: "李记车作", archetypes: ["workshop"], kind: "workshop" },
  { mark: "木", board: "赵家木作", archetypes: ["workshop"], kind: "workshop" },
];

export const COMMERCE_CONFIG = {
  /** Fraction of shops that get a vertical hanging banner (酒旗/布幌). */
  bannerChance: 0.85,
  /** Fraction that get a horizontal board over the door. */
  boardChance: 0.9,
  /** Fraction that get an awning. */
  canopyChance: 0.55,
  /** Stalls placed per metre of shop frontage, scaled by street stallDensity. */
  stallPerMetre: 0.06,
  /** Clear walkway kept in front of stalls, in metres. */
  walkwayClearance: 2.4,
};
