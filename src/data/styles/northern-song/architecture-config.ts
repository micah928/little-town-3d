import type { MaterialPalette } from "./material-config";
import { NORTHERN_SONG_MATERIALS } from "./material-config";

/**
 * Stage 2.5's eight street archetypes plus four compound landmarks. The
 * landmarks are forced onto reserved blocks rather than drawn from the zone
 * bag: a yamen or a temple cannot be squeezed between two shopfronts.
 */
export type HistoricalArchetype =
  | "house"
  | "storefront"
  | "restaurant"
  | "teahouse"
  | "inn"
  | "pharmacy"
  | "workshop"
  | "warehouse"
  | "courtyard-mansion"
  | "yamen"
  | "school"
  | "temple";

/** Roof forms kept deliberately small: 悬山/歇山/棚顶 plus plain gable. */
export type HistoricalRoofForm = "gable" | "overhang" | "hip" | "lean-to";

export interface ArchetypeRule {
  floors: [number, number];
  /** Footprint width/depth ranges in metres (game scale). */
  width: [number, number];
  depth: [number, number];
  roof: HistoricalRoofForm[];
  /** Share of parcels of this archetype within its zone pool. */
  weight: number;
  storefront: boolean;
  signboard: boolean;
  /** Building sits flat against the street frontage instead of centred. */
  frontageAligned: boolean;
  courtyard: boolean;
  materials: {
    wall: "plaster" | "brick";
    timber: "dark" | "warm";
  };
}

export const ARCHETYPE_RULES: Record<HistoricalArchetype, ArchetypeRule> = {
  house: {
    floors: [1, 2], width: [7, 11], depth: [7, 10], roof: ["gable", "overhang"],
    weight: 40, storefront: false, signboard: false, frontageAligned: false,
    courtyard: true, materials: { wall: "plaster", timber: "dark" },
  },
  storefront: {
    floors: [1, 2], width: [6, 10], depth: [7, 11], roof: ["gable", "lean-to"],
    weight: 22, storefront: true, signboard: true, frontageAligned: true,
    courtyard: false, materials: { wall: "plaster", timber: "warm" },
  },
  restaurant: {
    floors: [2, 3], width: [11, 16], depth: [12, 18], roof: ["hip", "gable"],
    weight: 4, storefront: true, signboard: true, frontageAligned: true,
    courtyard: false, materials: { wall: "brick", timber: "warm" },
  },
  teahouse: {
    floors: [1, 2], width: [9, 13], depth: [9, 13], roof: ["gable", "overhang"],
    weight: 6, storefront: true, signboard: true, frontageAligned: true,
    courtyard: false, materials: { wall: "plaster", timber: "warm" },
  },
  inn: {
    floors: [2, 2], width: [12, 17], depth: [13, 19], roof: ["gable", "hip"],
    weight: 3, storefront: true, signboard: true, frontageAligned: true,
    courtyard: true, materials: { wall: "brick", timber: "dark" },
  },
  pharmacy: {
    floors: [1, 2], width: [7, 10], depth: [8, 11], roof: ["gable"],
    weight: 4, storefront: true, signboard: true, frontageAligned: true,
    courtyard: false, materials: { wall: "plaster", timber: "warm" },
  },
  workshop: {
    floors: [1, 1], width: [8, 12], depth: [8, 13], roof: ["lean-to", "gable"],
    weight: 8, storefront: true, signboard: false, frontageAligned: true,
    courtyard: true, materials: { wall: "brick", timber: "dark" },
  },
  warehouse: {
    floors: [1, 2], width: [12, 18], depth: [10, 15], roof: ["gable", "lean-to"],
    weight: 5, storefront: false, signboard: false, frontageAligned: false,
    courtyard: false, materials: { wall: "brick", timber: "dark" },
  },
  // Landmarks: weight 0 keeps them out of the zone bag; see LANDMARK_LOTS.
  "courtyard-mansion": {
    floors: [2, 2], width: [22, 26], depth: [14, 16], roof: ["gable", "overhang"],
    weight: 0, storefront: false, signboard: false, frontageAligned: true,
    courtyard: true, materials: { wall: "brick", timber: "warm" },
  },
  yamen: {
    floors: [1, 2], width: [26, 30], depth: [12, 13], roof: ["hip", "gable"],
    weight: 0, storefront: false, signboard: false, frontageAligned: true,
    courtyard: true, materials: { wall: "brick", timber: "dark" },
  },
  school: {
    floors: [1, 2], width: [20, 24], depth: [12, 13], roof: ["gable", "hip"],
    weight: 0, storefront: false, signboard: false, frontageAligned: true,
    courtyard: true, materials: { wall: "plaster", timber: "dark" },
  },
  temple: {
    floors: [1, 2], width: [26, 30], depth: [12, 13], roof: ["hip"],
    weight: 0, storefront: false, signboard: false, frontageAligned: true,
    courtyard: true, materials: { wall: "brick", timber: "warm" },
  },
};

/** Timber member system shared by every historical building. */
export const TIMBER_SYSTEM = {
  /** Column spacing range in metres (间广). */
  columnSpacing: [2.6, 3.4] as [number, number],
  columnRadius: 0.16,
  beamHeight: 0.28,
  beamDepth: 0.2,
  /** Eave overhang beyond the wall plane. */
  eavesDepth: [0.9, 1.5] as [number, number],
  /** Roof pitch as rise/run. */
  roofPitch: [0.42, 0.58] as [number, number],
  railingHeight: 0.95,
  storefrontOpenRatio: 0.62,
  floorHeight: 3.0,
  /** Only the top tier of buildings gets bracket sets (斗拱). */
  bracketArchetypes: ["restaurant", "inn"] as HistoricalArchetype[],
};

export function archetypeMaterials(
  archetype: HistoricalArchetype,
  palette: MaterialPalette = NORTHERN_SONG_MATERIALS
): { wall: string; timber: string; roof: string } {
  const rule = ARCHETYPE_RULES[archetype];
  return {
    wall: rule.materials.wall === "brick" ? palette.wallBrick : palette.wallPlaster,
    timber: rule.materials.timber === "dark" ? palette.timberDark : palette.timberWarm,
    roof: palette.roofTile,
  };
}
