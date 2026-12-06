import type { TownProp } from "../types";
import type { WorldPoint2 } from "../coordinates";

/**
 * Street-side venue taxonomy from the Stage 8 V2 art brief. A venue is a piece
 * of ground the city dresses: a street frontage, a yard, a quay or a park.
 */
export type VenueKind =
  | "market-street"
  | "bridgehead-street"
  | "connector-street"
  | "residential-lane"
  | "riverside-walk"
  | "dock-yard"
  | "mansion-court"
  | "teahouse-front"
  | "yamen-front"
  | "school-court"
  | "temple-court"
  | "public-park";

/** Ground finish. One preset maps to one colour and one paving rhythm. */
export type SurfacePreset =
  | "stone-slab"
  | "irregular-slab"
  | "brick-paver"
  | "courtyard-paver"
  | "plaza-pattern"
  | "dock-deck"
  | "stone-step"
  | "gutter"
  | "bare-earth";

export type LandscapePreset =
  | "river-willow"
  | "temple-pine"
  | "courtyard-bamboo"
  | "street-locust"
  | "park-mixed"
  | "none";

export type PropPreset =
  | "market-front"
  | "tea-front"
  | "residential-front"
  | "civic-front"
  | "temple-front"
  | "dock-work"
  | "riverside-rest"
  | "none";

export type LightingPreset =
  | "market-lanterns"
  | "tea-lanterns"
  | "bridge-lanterns"
  | "temple-lanterns"
  | "dock-lamps"
  | "none";

export interface VenueStyleProfile {
  id: string;
  venueType: VenueKind;
  surfacePreset: SurfacePreset;
  landscapePreset: LandscapePreset;
  propPreset: PropPreset;
  lightingPreset: LightingPreset;
  /** 0..1: how much furniture the frontage carries. */
  decorationDensity: number;
  /** 0..1: how much planting the frontage carries. */
  vegetationDensity: number;
  allowTemporaryStalls: boolean;
  allowOutdoorSeating: boolean;
  allowFestivalDecoration: boolean;
}

/** A piece of ground selected from the real town, never invented from noise. */
export interface VenueSite {
  id: string;
  kind: VenueKind;
  profileId: string;
  center: WorldPoint2;
  /** Radians; the long axis of a street venue follows the road. */
  rotation: number;
  length: number;
  width: number;
  roadId?: string;
  buildingId?: string;
  dockId?: string;
  bridgeId?: string;
}

export interface PavementPatch {
  x: number;
  z: number;
  rotation: number;
  width: number;
  depth: number;
  preset: SurfacePreset;
}

export interface VenueLight {
  x: number;
  y: number;
  z: number;
  preset: LightingPreset;
}

export interface VenueDressingStats {
  venues: number;
  patches: number;
  props: number;
  plants: number;
  lights: number;
  rejected: number;
}

export interface VenueDressingPlan {
  venues: VenueSite[];
  patches: PavementPatch[];
  /** Furniture and plants share TownProp so one instanced renderer draws both. */
  props: TownProp[];
  lights: VenueLight[];
  stats: VenueDressingStats;
}
