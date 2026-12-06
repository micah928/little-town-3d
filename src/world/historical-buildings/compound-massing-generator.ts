import type { HistoricalArchetype } from "../../data/styles/northern-song/architecture-config";
import type {
  CompoundCourtyard,
  CompoundCourtyardRole,
  CompoundEntrance,
  CompoundMassing,
  CompoundMetadata,
  CompoundPart,
  CompoundPartRole,
  CompoundPath,
  CompoundPagoda,
  CompoundSpace,
  CompoundTier,
  CompoundType,
  PagodaConfig,
} from "../types/compound-massing";
import { DOOR_WIDTH, MASS_MARGIN, OPEN_ROLES, SPINE_WIDTH, planCompoundRoutes } from "./compound-geometry";

/** The four landmark archetypes are walled compounds; everything else is one mass. */
export const COMPOUND_ARCHETYPES: ReadonlySet<HistoricalArchetype> = new Set([
  "courtyard-mansion",
  "yamen",
  "school",
  "temple",
]);

const COMPOUND_TYPES: Partial<Record<HistoricalArchetype, CompoundType>> = {
  "courtyard-mansion": "mansion",
  yamen: "yamen",
  school: "school",
  temple: "temple",
};

const WALL_HEIGHT = 2.35;
const WALL_THICKNESS = 0.32;
const GATE_WIDTH = 4.8;
const GATE_DEPTH = 2.4;
const GATE_HEIGHT = 3.5;
const WING_WIDTH = 2.8;
const WING_HEIGHT = 3.1;
const COURT_INSET = 1.0;
/** Service rooms along the yard wall: one storey, no deeper than this, and never wider than the side yard allows. */
const ROOM_DEPTH = 3.0;
const ROOM_GAP = 0.45;
const ROOM_MIN = 1.6;
/** The screen wall stands just inside the gate, so it costs the forecourt its own thickness and no more. */
const SCREEN_DEPTH = 0.45;
const SCREEN_INSET = 0.1;

/** Flat surfaces that are walked on rather than built: they earn no coverage. */
const PAVING_ROLES: ReadonlySet<CompoundPartRole> = new Set(["court", "garden-plot", "stable-yard"]);
/** Rooms that hold a desk, a class or a shrine: four people each, reserved for staffing. */
const WORK_ROLES: ReadonlySet<CompoundPartRole> = new Set([
  "main-hall",
  "side-hall",
  "wing",
  "office",
  "waiting-hall",
  "lecture-hall",
  "classroom",
  "library",
  "study",
  "sutra-hall",
  "kitchen",
  "storehouse",
  "stable",
]);
/** Rooms somebody sleeps in: two residents each. */
const RESIDENCE_ROLES: ReadonlySet<CompoundPartRole> = new Set(["servant-room", "dormitory", "monk-cell"]);
/** Rooms that exist for the people arriving, not for the people working: the yamen's 等候区. */
const VISITOR_ROLES: ReadonlySet<CompoundPartRole> = new Set(["waiting-hall"]);
/** Square metres of yard one person needs to stand in a crowd. */
const YARD_AREA_PER_PERSON = 2;
/** How many people a gate passes while its doors stand open. */
const GATE_PEOPLE_PER_METRE = 2.5;

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function part(input: Omit<CompoundPart, "width" | "depth" | "height" | "x" | "z"> & {
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
}): CompoundPart {
  return {
    ...input,
    x: round(input.x, 3),
    z: round(input.z, 3),
    width: round(input.width, 3),
    depth: round(input.depth, 3),
    height: round(input.height, 3),
  };
}

/** Perimeter wall split at the gate so the entrance stays a real opening. */
function perimeter(width: number, depth: number): CompoundPart[] {
  const frontPier = (width - GATE_WIDTH) / 2;
  return [
    part({ role: "perimeter-wall", x: -width / 2, z: 0, width: WALL_THICKNESS, depth, height: WALL_HEIGHT, floors: 0, form: "gable", walkable: false }),
    part({ role: "perimeter-wall", x: width / 2, z: 0, width: WALL_THICKNESS, depth, height: WALL_HEIGHT, floors: 0, form: "gable", walkable: false }),
    part({ role: "perimeter-wall", x: 0, z: -depth / 2, width, depth: WALL_THICKNESS, height: WALL_HEIGHT, floors: 0, form: "gable", walkable: false }),
    part({ role: "perimeter-wall", x: -(GATE_WIDTH + frontPier) / 2, z: depth / 2, width: frontPier, depth: WALL_THICKNESS, height: WALL_HEIGHT, floors: 0, form: "gable", walkable: false }),
    part({ role: "perimeter-wall", x: (GATE_WIDTH + frontPier) / 2, z: depth / 2, width: frontPier, depth: WALL_THICKNESS, height: WALL_HEIGHT, floors: 0, form: "gable", walkable: false }),
  ];
}

function gate(depth: number): CompoundPart {
  return part({
    role: "gate",
    x: 0,
    z: depth / 2 - GATE_DEPTH / 2 + 0.1,
    width: GATE_WIDTH,
    depth: GATE_DEPTH,
    height: GATE_HEIGHT,
    floors: 1,
    form: "gable",
    walkable: true,
  });
}

function court(width: number, depth: number): CompoundPart {
  return part({
    role: "court",
    x: 0,
    z: 0,
    width: width - COURT_INSET,
    depth: depth - COURT_INSET,
    height: 0.14,
    floors: 0,
    form: "gable",
    walkable: true,
  });
}

/** The mansion's yard bands, read from the gate inward; each share is of the depth the walls leave. */
type MansionBandKey = "court" | "yimen" | "middle" | "hall" | "rear";

const TIER_BANDS: Record<CompoundTier, ReadonlyArray<readonly [MansionBandKey, number]>> = {
  small: [
    ["court", 0.42],
    ["hall", 0.34],
    ["rear", 0.24],
  ],
  medium: [
    ["court", 0.2],
    ["yimen", 0.13],
    ["middle", 0.22],
    ["hall", 0.3],
    ["rear", 0.15],
  ],
  large: [
    ["court", 0.26],
    ["yimen", 0.12],
    ["middle", 0.3],
    ["hall", 0.32],
  ],
};

interface MansionBand {
  key: MansionBandKey;
  top: number;
  bottom: number;
  depth: number;
  z: number;
}

function mansionBands(depth: number, tier: CompoundTier): MansionBand[] {
  return bandsOf(depth, TIER_BANDS[tier]);
}

/**
 * Cuts the depth the walls leave into axial bands, from the gate inward. Shares
 * are of that span, so the same programme fits any landmark lot.
 */
function bandsOf(depth: number, spec: ReadonlyArray<readonly [MansionBandKey, number]>): MansionBand[] {
  const gateInner = depth / 2 - GATE_DEPTH + 0.1;
  const rearInner = -depth / 2 + WALL_THICKNESS / 2;
  const span = gateInner - rearInner;
  let top = gateInner;
  return spec.map(([key, share]) => {
    const bandDepth = span * share;
    const band: MansionBand = { key, top, bottom: top - bandDepth, depth: bandDepth, z: top - bandDepth / 2 };
    top -= bandDepth;
    return band;
  });
}

interface RoomSpec {
  role: CompoundPartRole;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  facing?: 1 | -1;
  doorSide?: "x" | "z";
}

/** A room narrower than a doorway is not built at all, so no tier can emit a negative footprint. */
function pushRoom(parts: CompoundPart[], spec: RoomSpec): boolean {
  if (spec.width < ROOM_MIN || spec.depth < ROOM_MIN) return false;
  parts.push(
    part({
      role: spec.role,
      x: spec.x,
      z: spec.z,
      width: spec.width,
      depth: spec.depth,
      height: spec.height,
      floors: 1,
      form: "gable",
      walkable: true,
      facing: spec.facing,
      doorSide: spec.doorSide,
    })
  );
  return true;
}

/**
 * The three mansion programmes. Every tier keeps the same arrival sequence -- gate,
 * screen wall, forecourt -- and diverges behind it: one court and a rear service
 * yard (small); a second court behind a ceremonial gate, then a rear yard
 * (medium); or cross courts down both flanks of a wide main hall (large). Bands are
 * shares of the depth the walls leave, so a tier never depends on the lot it landed
 * on, and every doorway faces ground the route planner can actually reach.
 */
function mansionLayout(
  width: number,
  depth: number,
  floors: number,
  tier: CompoundTier
): { parts: CompoundPart[]; courtyards: CompoundCourtyard[] } {
  const halfW = width / 2;
  const wallX = halfW - WALL_THICKNESS / 2;
  const rearInner = -depth / 2 + WALL_THICKNESS / 2;
  const gateInner = depth / 2 - GATE_DEPTH + 0.1;
  const screenBack = gateInner - SCREEN_INSET - SCREEN_DEPTH;
  const forecourtHigh = screenBack - 0.15;
  const bands = mansionBands(depth, tier);
  const band = (key: MansionBandKey): MansionBand | undefined => bands.find((item) => item.key === key);

  const parts: CompoundPart[] = [];
  const courtyards: CompoundCourtyard[] = [];
  const hallHeight = floors > 1 ? Math.min(6.6, 3.3 * floors) : 4.1;

  const courtBand = band("court") as MansionBand;
  const hallBand = band("hall") as MansionBand;
  const yimenBand = band("yimen");
  const middleBand = band("middle");
  const rearBand = band("rear");

  const axisHalf = tier === "large" ? 6.5 : 5.5;
  parts.push(
    part({
      role: "main-hall",
      x: 0,
      z: hallBand.z,
      width: round(Math.min(width - (tier === "large" ? 5.0 : 5.2), axisHalf * 2), 3),
      depth: hallBand.depth,
      height: hallHeight,
      floors,
      form: "gable",
      walkable: true,
      facing: 1,
    })
  );

  if (yimenBand) {
    parts.push(
      part({ role: "yimen", x: 0, z: yimenBand.z, width: GATE_WIDTH, depth: yimenBand.depth, height: GATE_HEIGHT, floors: 1, form: "gable", walkable: true, facing: 1 })
    );
  }

  // Side bays: wings frame the forecourt in the two smaller programmes, a large
  // mansion trades them for cross courts that run the length of the compound.
  const wingX = halfW - 1.7;
  if (tier !== "large") {
    const wingDepth = Math.min(6.4, courtBand.depth + 0.5);
    for (const sx of [-1, 1]) {
      parts.push(
        part({ role: "wing", x: sx * wingX, z: courtBand.z, width: WING_WIDTH, depth: wingDepth, height: WING_HEIGHT, floors: 1, form: "gable", walkable: true })
      );
    }
  }

  const sideX = wallX - WING_WIDTH / 2 - 0.16;

  // Rooms that open sideways onto a cross court stand against the perimeter wall,
  // so the strip in front of them stays a walkable corridor.
  if (tier === "large") {
    const servingTop = (middleBand ? middleBand.top : courtBand.bottom) - 0.3;
    const servingBottom = rearInner + 0.3;
    const servingSpan = servingTop - servingBottom;
    const servicing: ReadonlyArray<readonly [CompoundPartRole, number]> = [
      ["servant-room", 2.9],
      ["kitchen", 2.9],
      ["storehouse", 3.0],
    ];
    const servingDepth = (servingSpan - ROOM_GAP * (servicing.length - 1)) / servicing.length;
    if (servingDepth >= ROOM_MIN) {
      servicing.forEach(([role, height], index) => {
        pushRoom(parts, {
          role,
          x: -sideX,
          z: servingTop - servingDepth / 2 - index * (servingDepth + ROOM_GAP),
          width: WING_WIDTH,
          depth: servingDepth,
          height,
          doorSide: "x",
        });
      });
      const corridorInner = sideX - WING_WIDTH / 2 - 0.2;
      const corridorOuter = axisHalf + 0.2;
      const corridorWidth = corridorInner - corridorOuter;
      if (corridorWidth >= 1.0) {
        courtyards.push(rectYard("service", -(corridorInner + corridorOuter) / 2, servingTop - servingSpan / 2, corridorWidth, servingSpan - 0.4, true));
      }
    }

    const studyDepth = Math.min(3.0, servingSpan * 0.45);
    const studyZ = servingTop - studyDepth / 2;
    const hasStudy = pushRoom(parts, { role: "study", x: sideX, z: studyZ, width: WING_WIDTH, depth: studyDepth, height: 3.1, doorSide: "x" });
    if (hasStudy) {
      const gardenTop = servingTop - studyDepth - ROOM_GAP;
      const gardenBottom = servingBottom + 0.2;
      const gardenOuter = wallX - 0.2;
      const gardenInner = axisHalf + 0.4;
      const gardenWidth = gardenOuter - gardenInner;
      const gardenDepth = gardenTop - gardenBottom;
      if (gardenWidth >= 1.5 && gardenDepth >= 1.5) {
        const gardenX = (gardenOuter + gardenInner) / 2;
        const gardenZ = (gardenTop + gardenBottom) / 2;
        courtyards.push(rectYard("garden", gardenX, gardenZ, gardenWidth, gardenDepth, false));
        parts.push(
          part({ role: "garden-plot", x: gardenX, z: gardenZ, width: gardenWidth - 0.8, depth: gardenDepth - 0.8, height: 0.22, floors: 0, form: "gable", walkable: false })
        );
      }
    }

    const bayDepth = Math.max(1.0, courtBand.depth - 0.5);
    parts.push(
      part({ role: "stable-yard", x: -(wallX - 1.5 - WALL_THICKNESS / 2), z: courtBand.z, width: 3.0, depth: bayDepth, height: 0.12, floors: 0, form: "gable", walkable: true })
    );
  }

  // Service rooms stand against the perimeter wall and open sideways onto the
  // cross corridor, so no room can ever sit in front of a wing doorway.
  if (tier === "medium" && middleBand) {
    const roomDepth = Math.min(ROOM_DEPTH, middleBand.depth - ROOM_GAP);
    pushRoom(parts, { role: "storehouse", x: -sideX, z: middleBand.z, width: WING_WIDTH, depth: roomDepth, height: 3.0, doorSide: "x" });
    pushRoom(parts, { role: "study", x: sideX, z: middleBand.z, width: WING_WIDTH, depth: roomDepth, height: 3.1, doorSide: "x" });
  }

  if (tier === "small" && rearBand) {
    const roomDepth = Math.min(2.6, rearBand.depth - ROOM_GAP);
    pushRoom(parts, { role: "storehouse", x: -sideX, z: rearBand.z, width: WING_WIDTH, depth: roomDepth, height: 3.0, doorSide: "x" });
    pushRoom(parts, { role: "stable", x: sideX, z: rearBand.z, width: WING_WIDTH, depth: roomDepth, height: 2.5, doorSide: "x" });
  }

  const frontYard = freeYard("front", parts, width, forecourtHigh, (yimenBand ?? hallBand).top + 0.4);
  if (frontYard) courtyards.push(frontYard);
  if (middleBand) {
    const middleYard = freeYard("middle", parts, width, (yimenBand ?? courtBand).bottom - 0.4, hallBand.top + 0.5);
    if (middleYard) courtyards.push(middleYard);
  }
  if (rearBand) {
    const rearYard = freeYard("rear", parts, width, hallBand.bottom - 0.4, rearInner + 0.3);
    if (rearYard) courtyards.push(rearYard);
  }

  return { parts, courtyards };
}

function rectYard(
  role: CompoundCourtyardRole,
  x: number,
  z: number,
  width: number,
  depth: number,
  paved: boolean
): CompoundCourtyard {
  return {
    role,
    x: round(x, 3),
    z: round(z, 3),
    width: round(width, 3),
    depth: round(depth, 3),
    area: round(width * depth, 2),
    paved,
  };
}

/**
 * The largest free rectangle across the axis between two z limits. Every mass
 * whose depth band crosses the candidate narrows it, so a yard can never be
 * declared where a hall already stands -- the courtyard is measured from the
 * parts, not asserted beside them.
 */
function freeYard(
  role: CompoundCourtyardRole,
  parts: readonly CompoundPart[],
  width: number,
  zHigh: number,
  zLow: number,
  pagoda?: CompoundPagoda
): CompoundCourtyard | null {
  const yardDepth = zHigh - zLow;
  if (yardDepth < 1.0) return null;

  const zMid = (zLow + zHigh) / 2;
  const zReach = yardDepth / 2;
  let half = width / 2 - WALL_THICKNESS - 0.3;
  for (const item of parts) {
    if (OPEN_ROLES.has(item.role) || item.role === "garden-plot") continue;
    if (Math.abs(item.z - zMid) > zReach + item.depth / 2 + MASS_MARGIN) continue;
    half = Math.min(half, Math.abs(item.x) - item.width / 2 - 0.3);
  }
  if (pagoda && Math.abs(pagoda.z - zMid) <= zReach + pagoda.baseWidth / 2 + MASS_MARGIN) {
    half = Math.min(half, Math.abs(pagoda.x) - pagoda.baseWidth / 2 - 0.3);
  }
  if (half < 1.0) return null;
  return rectYard(role, 0, zMid, half * 2, yardDepth, true);
}

/** The yard between the gate and the main hall, for the compound types with one court. */
function frontCourtyard(parts: readonly CompoundPart[], width: number, pagoda?: CompoundPagoda): CompoundCourtyard | null {
  const gate = parts.find((item) => item.role === "gate");
  const hall = parts.find((item) => item.role === "main-hall");
  if (!gate || !hall) return null;
  const screen = parts.find((item) => item.role === "screen-wall");
  const gateInner = gate.z - gate.depth / 2;
  const zHigh = Math.min(gateInner - 0.4, screen ? screen.z - screen.depth / 2 - 0.4 : gateInner - 0.4);
  return freeYard("front", parts, width, zHigh, hall.z + hall.depth / 2 + 0.6, pagoda);
}

function doorFacing(item: CompoundPart): CompoundEntrance["facing"] {
  if (item.doorSide === "x" || item.role === "wing") return item.x >= 0 ? "west" : "east";
  return (item.facing ?? 1) > 0 ? "south" : "north";
}

function measure(parts: readonly CompoundPart[], courtyards: readonly CompoundCourtyard[], lotArea: number): CompoundMetadata {
  let footprintArea = 0;
  for (const item of parts) {
    if (PAVING_ROLES.has(item.role)) continue;
    footprintArea += item.width * item.depth;
  }
  const courtyardArea = courtyards.reduce((total, yard) => total + yard.area, 0);
  return {
    lotArea: round(lotArea, 2),
    footprintArea: round(footprintArea, 2),
    courtyardArea: round(courtyardArea, 2),
    coverageRatio: round(footprintArea / lotArea, 3),
    openSpaceRatio: round(courtyardArea / lotArea, 3),
  };
}

function capacities(parts: readonly CompoundPart[], courtyards: readonly CompoundCourtyard[]): CompoundSpace[] {
  const spaces: CompoundSpace[] = [{ kind: "entry", capacity: Math.round(GATE_WIDTH * GATE_PEOPLE_PER_METRE) }];
  for (const yard of courtyards) {
    spaces.push({ kind: "assembly", courtyardRole: yard.role, capacity: Math.max(4, Math.floor(yard.area / YARD_AREA_PER_PERSON)) });
  }
  for (const item of parts) {
    if (VISITOR_ROLES.has(item.role)) spaces.push({ kind: "visitor", partRole: item.role, capacity: 6 });
    else if (WORK_ROLES.has(item.role)) spaces.push({ kind: "work", partRole: item.role, capacity: 4 });
    else if (RESIDENCE_ROLES.has(item.role)) spaces.push({ kind: "residence", partRole: item.role, capacity: 2 });
  }
  return spaces;
}

export interface CompoundMassingInput {
  archetype: HistoricalArchetype;
  width: number;
  depth: number;
  floors: number;
  /** Parcel area the compound stands on; coverage and open-space ratios divide by it. */
  lotArea?: number;
  /** Which mansion programme to build; ignored by the other compound types. */
  tier?: CompoundTier;
}

/** A pagoda is described by data: storeys, taper and finial come from here, not from the renderer. */
const PAGODA_BASE_HEIGHT = 1.2;
const PAGODA_STOREY_GAP = 0.5;
const PAGODA_CAP = { width: 2.2, rise: 1.0 };
const PAGODA_BODY_INSET = 0.6;

/**
 * Height of the tower the renderer actually draws: plinth, every storey with the
 * roof gap above it, the cap roof and the spire. The data layer owns all of it,
 * so a declared totalHeight and the silhouette can never disagree.
 */
export function pagodaHeight(config: Omit<PagodaConfig, "totalHeight">): number {
  const storeys = config.floors * (config.floorHeight + PAGODA_STOREY_GAP);
  return round(PAGODA_BASE_HEIGHT + storeys + PAGODA_CAP.rise + config.finialHeight, 2);
}

const PAGODA_PLAN: Omit<PagodaConfig, "totalHeight"> = {
  floors: 7,
  floorHeight: 3.0,
  baseWidth: 5.6,
  roofOverhang: 0.75,
  taperRatio: 0.92,
  finialHeight: 2.4,
};

export const PAGODA_CONFIG: PagodaConfig = { ...PAGODA_PLAN, totalHeight: pagodaHeight(PAGODA_PLAN) };

function pagodaFrom(config: PagodaConfig, x: number, z: number): CompoundPagoda {
  const bodyWidth = round(config.baseWidth - PAGODA_BODY_INSET, 3);
  return {
    x: round(x, 3),
    z: round(z, 3),
    baseWidth: config.baseWidth,
    baseHeight: PAGODA_BASE_HEIGHT,
    storeys: config.floors,
    storeyHeight: config.floorHeight,
    bodyWidth,
    taper: round(bodyWidth * (1 - config.taperRatio), 3),
    eaveOverhang: config.roofOverhang,
    eaveRise: round(config.roofOverhang * 0.85, 3),
    storeyGap: PAGODA_STOREY_GAP,
    capWidth: PAGODA_CAP.width,
    capRise: PAGODA_CAP.rise,
    finialHeight: config.finialHeight,
  };
}

/** The civic compounds: one axial programme each, cut from the same band rule as the mansions. */
type CivicArchetype = "yamen" | "school" | "temple";

const CIVIC_BANDS: Record<CivicArchetype, ReadonlyArray<readonly [MansionBandKey, number]>> = {
  yamen: [
    ["court", 0.2],
    ["yimen", 0.12],
    ["middle", 0.3],
    ["hall", 0.38],
  ],
  school: [
    ["court", 0.18],
    ["middle", 0.26],
    ["hall", 0.34],
    ["rear", 0.22],
  ],
  temple: [
    ["court", 0.22],
    ["middle", 0.26],
    ["hall", 0.3],
    ["rear", 0.22],
  ],
};

interface CivicLayout {
  parts: CompoundPart[];
  courtyards: CompoundCourtyard[];
  pagoda?: CompoundPagoda;
}

/**
 * Lays out a yamen, a school or a temple: gate, forecourt, a cross court lined
 * with offices, classrooms or cloisters, the main hall across the axis, and for
 * the temple a seven-storey pagoda in its own western court.
 */
function civicLayout(archetype: CivicArchetype, width: number, depth: number, floors: number): CivicLayout {
  const bands = bandsOf(depth, CIVIC_BANDS[archetype]);
  const bandOf = (key: MansionBandKey): MansionBand | undefined => bands.find((item) => item.key === key);
  const courtBand = bandOf("court");
  const yimenBand = bandOf("yimen");
  const middleBand = bandOf("middle");
  const hallBand = bandOf("hall");
  const rearBand = bandOf("rear");
  const parts: CompoundPart[] = [];
  const courtyards: CompoundCourtyard[] = [];
  const wallX = width / 2 - WALL_THICKNESS / 2;
  const sideX = wallX - WING_WIDTH / 2 - 0.16;
  const rearInner = -depth / 2 + WALL_THICKNESS / 2;
  const hallHeight = floors > 1 ? Math.min(6.6, 3.3 * floors) : archetype === "yamen" ? 4.1 : 4.4;

  // A second threshold on the axis: the yamen's 仪门.
  if (yimenBand) {
    parts.push(
      part({ role: "yimen", x: 0, z: yimenBand.z, width: GATE_WIDTH, depth: yimenBand.depth, height: GATE_HEIGHT, floors: 1, form: "gable", walkable: true, facing: 1 })
    );
  }

  // The hall that closes the axis.
  // A school lot is narrow, so its hall leaves a proper corridor to the side rooms
  // instead of the 0.1 m slot that would strand them behind the hall.
  // A temple hall also yields to the pagoda: the west court must fit the tower base,
  // otherwise the base would stand inside the hall's own footprint.
  const westFree = width / 2 - WALL_THICKNESS / 2 - 0.2;
  const hallWidth =
    archetype === "yamen"
      ? Math.min(width - 6.4, 13.4)
      : archetype === "school"
        ? Math.min(width - (WING_WIDTH + 1.5) * 2, 10.0)
        : Math.min(width - 8.0, 12.0, (westFree - 0.5 - PAGODA_CONFIG.baseWidth) * 2);
  if (hallBand) {
    parts.push(
      part({
        role: archetype === "school" ? "lecture-hall" : "main-hall",
        x: 0,
        z: hallBand.z,
        width: hallWidth,
        depth: hallBand.depth,
        height: hallHeight,
        floors,
        form: archetype === "school" ? "gable" : "hip",
        walkable: true,
      })
    );
  }

  // Rooms that line the cross court, hugging the wall and opening sideways.
  const addRoom = (role: CompoundPartRole, side: -1 | 1, band: MansionBand, height: number): void => {
    const roomDepth = Math.min(ROOM_DEPTH, band.depth - ROOM_GAP);
    pushRoom(parts, { role, x: side * sideX, z: band.z, width: WING_WIDTH, depth: roomDepth, height, doorSide: "x" });
  };
  if (archetype === "yamen" && middleBand) {
    addRoom("office", -1, middleBand, 3.1);
    addRoom("waiting-hall", 1, middleBand, 3.1);
  }
  if (archetype === "school") {
    if (middleBand) {
      addRoom("classroom", -1, middleBand, 3.2);
      addRoom("study", 1, middleBand, 3.1);
    }
    if (rearBand) addRoom("library", -1, rearBand, 3.0);
  }
  let pagoda: CompoundPagoda | undefined;
  if (archetype === "temple") {
    if (middleBand) addRoom("sutra-hall", 1, middleBand, WING_HEIGHT);
    if (rearBand) addRoom("monk-cell", 1, rearBand, 2.9);
    if (middleBand && hallBand) {
      // The pagoda takes the western strip: its own court, clear of the hall and the cloister.
      const inner = -(hallWidth / 2 + 0.3);
      const outer = -wallX + 0.2;
      const towerX = (inner + outer) / 2;
      const towerZ = (middleBand.top + hallBand.bottom) / 2;
      pagoda = pagodaFrom(PAGODA_CONFIG, towerX, towerZ);
      courtyards.push(rectYard("pagoda", towerX, towerZ, Math.abs(outer - inner), middleBand.top - hallBand.bottom, true));
    }
  }

  const gateInner = depth / 2 - GATE_DEPTH + 0.1;
  const frontHigh = gateInner - 0.3;
  const frontLow = (yimenBand ?? middleBand ?? courtBand)!.top + 0.2;
  const front = freeYard("front", parts, width, frontHigh, frontLow, pagoda);
  if (front) courtyards.push(front);
  if (middleBand) {
    const middle = freeYard("middle", parts, width, (yimenBand ?? courtBand)!.bottom - 0.4, (hallBand ?? middleBand).top + 0.5, pagoda);
    if (middle) courtyards.push(middle);
  }
  if (rearBand && hallBand) {
    const rear = freeYard("rear", parts, width, hallBand.bottom - 0.4, rearInner + 0.3, pagoda);
    if (rear) courtyards.push(rear);
  }

  return { parts, courtyards, pagoda };
}

/**
 * Builds the compound massing: the parts the renderer draws and the metadata the
 * navigation, staffing and reporting layers read. Paths are planned here, once,
 * and the walk generator replays them, so a door and the legs that reach it can
 * never disagree.
 */
export function buildCompoundMassing(input: CompoundMassingInput): CompoundMassing | null {
  const { archetype, floors } = input;
  if (!COMPOUND_ARCHETYPES.has(archetype)) return null;
  const width = round(input.width, 3);
  const depth = round(input.depth, 3);

  const parts: CompoundPart[] = [];
  // Only a mansion keeps a 影壁 behind the gate: it has the forecourt depth to spare.
  // A yamen's second threshold is its 仪门, which already blocks the sight line.
  if (archetype === "courtyard-mansion") {
    const screenZ = depth / 2 - GATE_DEPTH + 0.1 - SCREEN_INSET - SCREEN_DEPTH / 2;
    parts.push(
      part({ role: "screen-wall", x: 0, z: screenZ, width: 4.6, depth: SCREEN_DEPTH, height: 2.92, floors: 0, form: "gable", walkable: false })
    );
  }
  parts.push(...perimeter(width, depth), court(width, depth), gate(depth));

  if (archetype === "courtyard-mansion") {
    const tier = input.tier ?? "medium";
    const layout = mansionLayout(width, depth, floors, tier);
    parts.push(...layout.parts);
    return finish(archetype, width, depth, parts, undefined, input.lotArea, layout.courtyards, tier);
  }

  if (archetype !== "yamen" && archetype !== "school" && archetype !== "temple") return null;
  const layout = civicLayout(archetype, width, depth, floors);
  parts.push(...layout.parts);
  return finish(archetype, width, depth, parts, layout.pagoda, input.lotArea, layout.courtyards);
}

/** Attaches the measured yard, the planned routes and the derived metadata. */
function finish(
  archetype: HistoricalArchetype,
  width: number,
  depth: number,
  parts: CompoundPart[],
  pagoda: CompoundPagoda | undefined,
  lotArea: number | undefined,
  plannedYards?: readonly CompoundCourtyard[],
  tier?: CompoundTier
): CompoundMassing {
  const yard = { width, depth, wallHeight: WALL_HEIGHT };
  const plan = planCompoundRoutes(parts, yard, pagoda ? [{ x: pagoda.x, z: pagoda.z, width: pagoda.baseWidth, depth: pagoda.baseWidth }] : []);
  const courtyards = plannedYards
    ? [...plannedYards]
    : [frontCourtyard(parts, width, pagoda)].filter((yard_): yard_ is CompoundCourtyard => yard_ !== null);

  const entrances: CompoundEntrance[] = [];
  const gateIndex = parts.findIndex((item) => item.role === "gate");
  if (gateIndex >= 0) {
    const gatePart = parts[gateIndex];
    entrances.push({ role: "gate", partIndex: gateIndex, partRole: "gate", x: gatePart.x, z: gatePart.z, facing: "south", width: round(gatePart.width, 3) });
  }
  const paths: CompoundPath[] = [];
  if (plan) {
    paths.push({ kind: "spine", points: plan.spine, width: SPINE_WIDTH });
    for (const door of plan.doors) {
      const room = parts[door.partIndex];
      entrances.push({
        role: "hall-door",
        partIndex: door.partIndex,
        partRole: door.role,
        x: round(door.point.x, 3),
        z: round(door.point.z, 3),
        facing: doorFacing(room),
        width: DOOR_WIDTH,
      });
      paths.push({ kind: "spur", points: door.route, width: DOOR_WIDTH, toRole: door.role, toPartIndex: door.partIndex });
    }
  }

  return {
    type: COMPOUND_TYPES[archetype] ?? "commercial",
    tier,
    yard,
    parts,
    courtyards,
    entrances,
    paths,
    spaces: capacities(parts, courtyards),
    metadata: measure(parts, courtyards, lotArea ?? width * depth),
    pagoda,
    blockedRoles: plan?.blockedRoles ?? [],
  };
}
