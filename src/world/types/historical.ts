import type { WorldPoint2, WorldPoint3 } from "../coordinates";
import type {
  DockType,
} from "../../data/styles/northern-song/river-config";
import type {
  HistoricalArchetype,
  HistoricalRoofForm,
} from "../../data/styles/northern-song/architecture-config";
import type { SignageEntry } from "../../data/styles/northern-song/commerce-config";
import type { CompoundMassing } from "./compound-massing";
import type { FloorUse } from "../riverfront/frontage-types";

/** Meandering river: centre-line polyline plus a flat water band either side. */
export interface RiverSystem {
  id: string;
  name: string;
  centerline: WorldPoint2[];
  width: number;
  depth: number;
  bankWidth: number;
  navigationEnabled: boolean;
  docks: string[];
  bridges: string[];
}

export interface RiverDock {
  id: string;
  position: WorldPoint3;
  rotation: number;
  width: number;
  type: DockType;
  buildingIds: string[];
  accessRoadId?: string;
  side: "north" | "south";
  boatCount: number;
}

export type BridgeType = "rainbow" | "flat";

/** Timber arch bridge. All members are derived from these parameters at render time. */
export interface Bridge {
  id: string;
  name: string;
  type: BridgeType;
  span: number;
  deckWidth: number;
  deckHeight: number;
  archRise: number;
  beamCount: number;
  railingHeight: number;
  timberThickness: number;
  start: WorldPoint2;
  end: WorldPoint2;
  center: WorldPoint2;
  rotation: number;
  roadId: string;
  /** Supports inside the water. A woven arch must keep this empty. */
  piers: WorldPoint2[];
  /** Headroom under the crown at the highest water level. */
  navigationClearance: number;
  /** Marks the town's primary landmark so the renderer can dress it up. */
  landmark: boolean;
}

export interface Storefront {
  id: string;
  buildingId: string;
  kind: SignageEntry["kind"];
  mark: string;
  board: string;
  roadId: string;
  entrance: WorldPoint3;
  /** Rotation (radians) the shopfront faces along. */
  facing: number;
  frontageWidth: number;
  signboard: WorldPoint3 | null;
  banner: WorldPoint3 | null;
  stallCount: number;
}

export interface HistoricalBuildingData {
  archetype: HistoricalArchetype;
  roof: {
    form: HistoricalRoofForm;
    pitch: number;
    eavesDepth: number;
    tileStyle: string;
  };
  structure: {
    material: string;
    columnSpacing: number;
    timberColor: string;
  };
  facade: {
    wallMaterial: string;
    storefrontEnabled: boolean;
    signboardEnabled: boolean;
  };
  frontageRoadId: string | null;
  /** Which side of the footprint faces the street: 0=+Z, 1=+X, 2=-Z, 3=-X. */
  frontageSide: 0 | 1 | 2 | 3;
  courtyard: boolean;
  /** This building is part of the continuous shop wall facing the river. */
  riverfront?: boolean;
  /** A riverfront building at a bridge foot, allowed to rise above the shop row. */
  bridgehead?: boolean;
  /** False for a scenic shopfront that is not an operating business yet. */
  economyEnabled?: boolean;
  /** Storey programme of a riverfront shop: what each floor is for. */
  floorUses?: FloorUse[];
  /** Metres the riverfront gallery hangs past the front wall; 0 means none. */
  galleryDepth?: number;
  /** The walled yard and the halls inside it; landmark archetypes only. */
  compound?: CompoundMassing;
}
