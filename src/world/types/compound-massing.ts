/**
 * A landmark compound as massing data: the walled yard plus the halls inside it.
 * Coordinates are the building local frame, so every part moves and rotates with
 * its parent building. Roles are semantic, not decorative: navigation, staffing
 * and the economy read the role instead of guessing it from box sizes.
 */
export type CompoundType = "mansion" | "yamen" | "school" | "temple" | "commercial";

/** Mansions come in three programmes; the other types do not use a tier. */
export type CompoundTier = "small" | "medium" | "large";

export type CompoundPartRole =
  | "screen-wall"
  | "perimeter-wall"
  | "gate"
  | "court"
  | "main-hall"
  | "wing"
  | "side-hall"
  | "servant-room"
  | "kitchen"
  | "storehouse"
  | "stable"
  | "study"
  | "library"
  | "lecture-hall"
  | "classroom"
  | "office"
  | "waiting-hall"
  | "yimen"
  | "sutra-hall"
  | "monk-cell"
  | "dormitory"
  | "garden-plot"
  | "stable-yard";

export type CompoundPartForm = "hip" | "gable";

export interface CompoundPart {
  role: CompoundPartRole;
  /** Centre in the building local frame: +x towards the width side, +z towards the street frontage. */
  x: number;
  z: number;
  width: number;
  depth: number;
  /** Wall height of the storey stack; halls with `floors` > 1 are taller than one storey. */
  height: number;
  floors: number;
  form: CompoundPartForm;
  /** Pedestrians may stand inside or pass through: gate passage, hall interior, paved court. */
  walkable: boolean;
  /** Which face the door opens through: +z (default) toward the street frontage, -z back into the yard. */
  facing?: 1 | -1;
  /**
   * Which wall the door pierces. Halls open through +z/-z; a room that lines a
   * cross court opens through a side wall toward the centre line, and the ridge
   * turns a quarter turn with it.
   */
  doorSide?: "x" | "z";
}

/** The temple pagoda; every dimension is a parameter so a taller or thinner pagoda needs no code change. */
export interface CompoundPagoda {
  x: number;
  z: number;
  /** Stone plinth footprint. */
  baseWidth: number;
  /** Plinth plus cap, i.e. the height the first timber storey stands on. */
  baseHeight: number;
  storeys: number;
  storeyHeight: number;
  /** Width of the lowest timber storey; each storey above steps in by `taper`. */
  bodyWidth: number;
  taper: number;
  /** Horizontal run of each storey eave past the storey body. */
  eaveOverhang: number;
  /** Vertical rise of each storey eave. */
  eaveRise: number;
  /** Vertical gap between one storey's roof and the next storey's body. */
  storeyGap: number;
  /** Cap roof above the top storey: its width and its rise. */
  capWidth: number;
  capRise: number;
  /** Spire above the cap roof; the visibility rules budget for it. */
  finialHeight: number;
}

/** The task-book pagoda parameters, from which a CompoundPagoda is derived. */
export interface PagodaConfig {
  floors: number;
  totalHeight: number;
  baseWidth: number;
  floorHeight: number;
  roofOverhang: number;
  taperRatio: number;
  finialHeight: number;
}

export type CompoundCourtyardRole = "front" | "middle" | "rear" | "side" | "garden" | "pagoda" | "service" | "public";

/** A courtyard with a real rectangle and area, so coverage and open-space ratios are measurable. */
export interface CompoundCourtyard {
  role: CompoundCourtyardRole;
  x: number;
  z: number;
  width: number;
  depth: number;
  area: number;
  /** Paved yards are stone; a garden courtyard is soil and planting, never a stone slab. */
  paved: boolean;
}

export type CompoundEntranceRole = "gate" | "postern" | "service-gate" | "hall-door";

/** Every way in and out of a compound, with the width an evacuation or queue estimate needs. */
export interface CompoundEntrance {
  role: CompoundEntranceRole;
  /** Index into `parts` of the room or gate this entrance belongs to. */
  partIndex?: number;
  partRole?: CompoundPartRole;
  x: number;
  z: number;
  facing: "north" | "south" | "east" | "west";
  width: number;
}

export type CompoundPathKind = "spine" | "spur";

/** Internal path centreline in the building local frame. */
export interface CompoundPath {
  kind: CompoundPathKind;
  points: Array<{ x: number; z: number }>;
  width: number;
  /** Room this spur serves; absent on the spine. */
  toRole?: CompoundPartRole;
  toPartIndex?: number;
}

export type CompoundSpaceKind = "residence" | "work" | "visitor" | "assembly" | "entry";

/** Reserved place interface: what a compound offers residents, staff, visitors and queues. */
export interface CompoundSpace {
  kind: CompoundSpaceKind;
  partRole?: CompoundPartRole;
  courtyardRole?: CompoundCourtyardRole;
  /** How many people the place holds; a reserved figure, not a simulation input yet. */
  capacity: number;
}

export interface CompoundMetadata {
  lotArea: number;
  /** Sum of the built footprints: walls and halls, minus paving and planting. */
  footprintArea: number;
  courtyardArea: number;
  /** Built footprint over lot area. */
  coverageRatio: number;
  /** Courtyard area over lot area. */
  openSpaceRatio: number;
}

export interface CompoundMassing {
  type: CompoundType;
  tier?: CompoundTier;
  /** Walled yard outline and its perimeter wall height. */
  yard: { width: number; depth: number; wallHeight: number };
  parts: CompoundPart[];
  courtyards: CompoundCourtyard[];
  entrances: CompoundEntrance[];
  paths: CompoundPath[];
  spaces: CompoundSpace[];
  metadata: CompoundMetadata;
  pagoda?: CompoundPagoda;
  /** Walkable rooms whose door no path can reach: a massing defect, reported not hidden. */
  blockedRoles: CompoundPartRole[];
}
