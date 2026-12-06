/**
 * Structural checks for the traditional-building renderers.
 *
 * The input is assembled by the renderer out of the numbers it has already
 * computed — post heads, the planned column grid, the wall segments it got back
 * from `wallSegmentsAroundOpenings`, storey levels, the eave strip and the ridge
 * cap. No rule re-derives a model of its own, so a rule can only pass on the
 * geometry that was actually placed, not on a parallel calculation.
 *
 * Every rule compares two placed numbers, and every violation carries a message
 * with both numbers plus a building-local anchor so a reviewer can point at it.
 */

export type StructureCode =
  | "column-foot"
  | "column-head"
  | "column-window"
  | "column-wall"
  | "beam-column"
  | "gable"
  | "eave"
  | "roof"
  | "multi-storey";

export type StructureSeverity = "error" | "warn";

export interface Violation {
  code: StructureCode;
  severity: StructureSeverity;
  buildingId?: string;
  message: string;
  /** Building-local metres: x across the frontage, y up, z through the depth. */
  anchor?: [number, number, number];
}

export const STRUCTURE_CODES: StructureCode[] = [
  "column-foot",
  "column-head",
  "column-window",
  "column-wall",
  "beam-column",
  "gable",
  "eave",
  "roof",
  "multi-storey",
];

/**
 * What the hole is for. A shopfront aperture is a structural bay, not a hole a
 * post has to stay out of: the mid post of a wide shopfront stands in it.
 */
export type StructureOpeningKind = "door" | "window" | "storefront";

/** A hole in a facade wall, measured along the face axis from the face centre. */
export interface StructureOpening {
  kind: StructureOpeningKind;
  start: number;
  end: number;
  bottom: number;
  top: number;
}

/** One wall piece as `wallSegmentsAroundOpenings` returned it. */
export interface StructureWallSegment {
  center: number;
  length: number;
  bottom: number;
  height: number;
}

export interface StructureColumn {
  /** Position along the face axis, from the face centre. */
  x: number;
  foot: number;
  head: number;
  width: number;
  /** Stone plinth under the post, when one is drawn. */
  plinth?: { foot: number; top: number };
  /** Roof underside above a gable post: the head may not poke through it. */
  headroom?: number;
  /** Extent along the face normal (positive outwards), used to tell whether a wall swallows the post. */
  normal?: [number, number];
}

export interface StructureBeam {
  /** Centre height and section height. */
  y: number;
  height: number;
  start: number;
  end: number;
}

export interface StructureFace {
  /** The axis the face runs along; `plane` is its coordinate on the other axis. */
  axis: "x" | "z";
  plane: number;
  length: number;
  /** Highest legal wall or post head at this face: the roof underside there. */
  wallHead: number;
  /** Extent of this face's wall band along the normal, when the face has walls. */
  wallNormal?: [number, number];
  /** True when both ends of the face are closed by full-height walls the beams run into. */
  endWalls?: boolean;
  columns: StructureColumn[];
  beams: StructureBeam[];
  openings: StructureOpening[];
  walls: StructureWallSegment[];
}

/** One storey band above the ground floor, as the storey loop built it. */
export interface StructureBandFace {
  columns: StructureColumn[];
  openings: StructureOpening[];
  walls: StructureWallSegment[];
}

export interface StructureBand {
  /** Floor level the band stands on: the beam top it was built from. */
  bottom: number;
  /** Wall head of the band. */
  top: number;
  front: StructureBandFace;
  rear: StructureBandFace;
}

export interface StructureEave {
  slabTop: number;
  slabBottom: number;
  stripCentre: number;
  stripHeight: number;
  /** Length of the eave strip (frontage plus overhang). */
  length: number;
  /** Half depth to the eave strip plane. */
  halfDepth: number;
}

export interface StructureEaveStrip {
  face: "front" | "rear";
  y: number;
  height: number;
}

export type StructureRoofForm = "gable" | "overhang" | "hip" | "lean-to";

export interface StructureRoof {
  form: StructureRoofForm;
  /** Ridge rise above the eave slab top. */
  rise: number;
  /** Roof underside over the front eave posts (the renderer's `headAt`). */
  frontUnderside: number;
  /** Roof underside at the rear wall plane. */
  rearUnderside: number;
  /** Slab underside at the ridge. */
  ridgeUnderside: number;
  /** Slab top at the ridge. */
  roofTop: number;
  strips: StructureEaveStrip[];
  /** Tile-cap row centre: it hangs off the eave strip, not off the slab. */
  tileCapY: number;
  /** Gable infill panel (悬山/单坡 close their ends with one); null for a hip. */
  gableInfill: { base: number; apex: number } | null;
  /** Lean-to: top of the rear band that carries the high edge. */
  highEdge?: number;
}

export interface StructureRidge {
  y: number;
  height: number;
  length: number;
}

/** Everything the nine rules need, all of it placed by the renderer. */
export interface StructureSnapshot {
  width: number;
  depth: number;
  floors: number;
  /** Platform top: post feet and wall bottoms stand here. */
  plinthTop: number;
  /** Eave slab top (the building's `height`). */
  bodyTop: number;
  /** Front eave post head: the lintel's underside. */
  eavePostTop: number;
  eave: StructureEave;
  roof: StructureRoof;
  ridge: StructureRidge | null;
  front: StructureFace;
  rear: StructureFace;
  /** The gable face, running along z. */
  side: StructureFace;
  /** Storey levels, gallery top to eave post head. */
  storeys: number[];
  bands: StructureBand[];
}

export interface StreetStructureInput extends StructureSnapshot {
  buildingId: string;
}

export interface BlockStructureInput extends StructureSnapshot {
  buildingId: string;
  /** Compound part role the block was built for. */
  part: string;
}

/** Numbers the renderer places exactly must match exactly. */
const TIGHT = 0.005;
/** Slack for members that close onto each other without an exact join. */
const GAP = 0.06;

const fmt = (value: number): string => value.toFixed(3);

const beamBottom = (beam: StructureBeam): number => beam.y - beam.height / 2;
const beamTop = (beam: StructureBeam): number => beam.y + beam.height / 2;
const wallTop = (wall: StructureWallSegment): number => wall.bottom + wall.height;
const wallStart = (wall: StructureWallSegment): number => wall.center - wall.length / 2;
const wallEnd = (wall: StructureWallSegment): number => wall.center + wall.length / 2;

const near = (a: number, b: number, tolerance = TIGHT): boolean => Math.abs(a - b) <= tolerance;

const intervalOverlap = (a0: number, a1: number, b0: number, b1: number): number =>
  Math.min(a1, b1) - Math.max(a0, b0);

interface CheckContext {
  buildingId?: string;
  violations: Violation[];
}

function report(
  context: CheckContext,
  code: StructureCode,
  severity: StructureSeverity,
  message: string,
  anchor: [number, number, number],
): void {
  const violation: Violation = { code, severity, message, anchor };
  if (context.buildingId !== undefined) violation.buildingId = context.buildingId;
  context.violations.push(violation);
}

function anchorAt(face: StructureFace, along: number, y: number): [number, number, number] {
  return face.axis === "x" ? [along, y, face.plane] : [face.plane, y, along];
}

/** A face plus every storey band that was built on it: rules need them merged. */
interface FaceModel {
  label: string;
  face: StructureFace;
  columns: StructureColumn[];
  beams: StructureBeam[];
  openings: StructureOpening[];
  walls: StructureWallSegment[];
}

function faceModel(label: string, face: StructureFace, bands: StructureBand[], which: "front" | "rear"): FaceModel {
  const columns = [...face.columns];
  const openings = [...face.openings];
  const walls = [...face.walls];
  for (const band of bands) {
    const bandFace = band[which];
    columns.push(...bandFace.columns);
    openings.push(...bandFace.openings);
    walls.push(...bandFace.walls);
  }
  return { label, face, columns, beams: [...face.beams], openings, walls };
}

function checkColumnFeet(context: CheckContext, model: FaceModel, plinthTop: number): void {
  for (const column of model.columns) {
    const anchor = anchorAt(model.face, column.x, column.foot);
    if (column.plinth) {
      if (column.plinth.top - column.plinth.foot <= TIGHT) {
        report(context, "column-foot", "error",
          `${model.label}柱础高度不为正：x=${fmt(column.x)} 础底 ${fmt(column.plinth.foot)} 础顶 ${fmt(column.plinth.top)}`, anchor);
        continue;
      }
      if (column.plinth.foot > plinthTop + GAP) {
        report(context, "column-foot", "error",
          `${model.label}柱础悬空：x=${fmt(column.x)} 础底 ${fmt(column.plinth.foot)} 高于台基面 ${fmt(plinthTop)}`, anchor);
      }
      if (column.plinth.top < column.foot - TIGHT) {
        report(context, "column-foot", "error",
          `${model.label}柱脚悬空：x=${fmt(column.x)} 柱脚 ${fmt(column.foot)} 高于柱础顶 ${fmt(column.plinth.top)}`, anchor);
      }
      continue;
    }
    if (near(column.foot, plinthTop, GAP)) continue;
    // Upper-storey posts stand on the floor beam of the storey below, not on the platform.
    if (model.beams.some((beam) => near(beamTop(beam), column.foot, 0.012))) continue;
    report(context, "column-foot", "error",
      `${model.label}柱脚未落在台基面：x=${fmt(column.x)} 柱脚 ${fmt(column.foot)}，台基面 ${fmt(plinthTop)}`, anchor);
  }
}

function checkColumnHeads(context: CheckContext, model: FaceModel): void {
  for (const column of model.columns) {
    // Gable posts carry the roof slab directly and are checked by the gable rule.
    if (column.headroom !== undefined) continue;
    const anchor = anchorAt(model.face, column.x, column.head);
    const spanning = model.beams.filter((beam) => column.x >= beam.start - TIGHT && column.x <= beam.end + TIGHT);
    const seated = spanning.some((beam) => near(beamBottom(beam), column.head, 0.012));
    if (seated) continue;
    const crossed = spanning.find((beam) => beamBottom(beam) < column.head - 0.012 && beamTop(beam) > column.head + 0.012);
    if (crossed) {
      report(context, "column-head", "error",
        `${model.label}柱顶穿入梁枋：x=${fmt(column.x)} 柱顶 ${fmt(column.head)} 落在梁 ${fmt(beamBottom(crossed))}–${fmt(beamTop(crossed))} 之内`, anchor);
      continue;
    }
    const nearest = spanning
      .map((beam) => ({ bottom: beamBottom(beam), delta: Math.abs(beamBottom(beam) - column.head) }))
      .sort((a, b) => a.delta - b.delta)[0];
    if (!nearest) {
      report(context, "column-head", "error",
        `${model.label}柱顶无梁枋承接：x=${fmt(column.x)} 柱顶 ${fmt(column.head)} 在这一面没有跨过柱位的梁`, anchor);
      continue;
    }
    report(context, "column-head", "error",
      `${model.label}柱顶与梁底脱空：x=${fmt(column.x)} 柱顶 ${fmt(column.head)} 梁底 ${fmt(nearest.bottom)} 相差 ${fmt(nearest.delta)}`, anchor);
  }
}

/** The eave frame has to land on the roof underside: no gap, no poke-through. */
function checkEaveClosure(
  context: CheckContext,
  model: FaceModel,
  underside: number,
): void {
  if (model.face.beams.length === 0) {
    report(context, "column-head", "error",
      `${model.label}没有檐口梁：柱头之上缺额枋或压顶`, [0, underside, model.face.plane]);
    return;
  }
  const top = Math.max(...model.face.beams.map(beamTop));
  if (near(top, underside, GAP)) return;
  report(context, "column-head", "error",
    `${model.label}檐口梁顶与屋面底不闭合：梁顶 ${fmt(top)} 屋面底 ${fmt(underside)} 相差 ${fmt(top - underside)}`,
    [0, top, model.face.plane]);
}

function checkColumnOpenings(context: CheckContext, model: FaceModel): void {
  for (const column of model.columns) {
    for (const opening of model.openings) {
      if (opening.kind === "storefront") continue;
      const horizontal = intervalOverlap(
        column.x - column.width / 2, column.x + column.width / 2, opening.start, opening.end);
      if (horizontal <= TIGHT) continue;
      const vertical = intervalOverlap(column.foot, column.head, opening.bottom, opening.top);
      if (vertical <= TIGHT) continue;
      report(context, "column-window", "error",
        `${model.label}柱身穿洞口：x=${fmt(column.x)} 柱 ${fmt(column.x - column.width / 2)}–${fmt(column.x + column.width / 2)} 与洞 ${fmt(opening.start)}–${fmt(opening.end)} 相交 ${fmt(horizontal)}`,
        anchorAt(model.face, column.x, opening.bottom));
    }
  }
}

function checkWalls(context: CheckContext, model: FaceModel, plinthTop: number): void {
  const supports: number[] = [plinthTop];
  for (const beam of model.beams) supports.push(beamTop(beam));
  for (const opening of model.openings) supports.push(opening.top);

  for (const wall of model.walls) {
    const anchor = anchorAt(model.face, wall.center, wall.bottom + wall.height / 2);
    if (wallTop(wall) > model.face.wallHead + GAP) {
      report(context, "column-wall", "error",
        `${model.label}墙头高出屋面底：墙段 ${fmt(wallStart(wall))}–${fmt(wallEnd(wall))} 墙顶 ${fmt(wallTop(wall))} 上限 ${fmt(model.face.wallHead)}`,
        anchor);
    }
    if (!supports.some((level) => near(wall.bottom, level, 0.012))) {
      report(context, "column-wall", "error",
        `${model.label}墙段悬空：墙段 ${fmt(wallStart(wall))}–${fmt(wallEnd(wall))} 墙底 ${fmt(wall.bottom)} 之下无台基、梁顶或洞楣`,
        anchor);
    }
    const wallNormal = model.face.wallNormal;
    if (!wallNormal) continue;
    for (const column of model.columns) {
      if (!column.normal) continue;
      const overlap = intervalOverlap(
        column.x - column.width / 2, column.x + column.width / 2, wallStart(wall), wallEnd(wall));
      if (overlap <= column.width / 2 + TIGHT) continue;
      const buried = column.normal[0] >= wallNormal[0] - TIGHT && column.normal[1] <= wallNormal[1] + TIGHT;
      if (!buried) continue;
      report(context, "column-wall", "error",
        `${model.label}墙垛埋住柱身：x=${fmt(column.x)} 柱法向 ${fmt(column.normal[0])}–${fmt(column.normal[1])} 落在墙 ${fmt(wallNormal[0])}–${fmt(wallNormal[1])} 内，墙段 ${fmt(wallStart(wall))}–${fmt(wallEnd(wall))}`,
        anchor);
    }
  }
}

function checkBeams(context: CheckContext, model: FaceModel): void {
  for (const beam of model.beams) {
    const anchor = anchorAt(model.face, (beam.start + beam.end) / 2, beam.y);
    if (beam.end - beam.start <= TIGHT) {
      report(context, "beam-column", "error",
        `${model.label}梁枋长度为零：span ${fmt(beam.start)}–${fmt(beam.end)}`, anchor);
      continue;
    }
    const overhang = Math.max(Math.abs(beam.start), Math.abs(beam.end)) - model.face.length / 2;
    if (overhang > 0.35 + TIGHT) {
      report(context, "beam-column", "warn",
        `${model.label}梁枋出挑过大：span ${fmt(beam.start)}–${fmt(beam.end)} 超出墙面 ${fmt(overhang)}`, anchor);
    }
    const seated = model.columns.filter((column) => {
      if (column.x < beam.start - TIGHT || column.x > beam.end + TIGHT) return false;
      if (near(beamBottom(beam), column.head, 0.012)) return true;
      // A beam let into the post shaft is carried by it just as well as one on top.
      return column.foot <= beam.y && column.head >= beam.y - TIGHT;
    });
    const walled = model.walls.filter((wall) => {
      if (wallTop(wall) < beamBottom(beam) - 0.012) return false;
      const startAtEnd = near(wallStart(wall), beam.start, 0.35) || near(wallEnd(wall), beam.start, 0.35);
      const endAtEnd = near(wallStart(wall), beam.end, 0.35) || near(wallEnd(wall), beam.end, 0.35);
      return startAtEnd || endAtEnd;
    });
    const endsClosed =
      model.face.endWalls === true &&
      near(Math.abs(beam.start), model.face.length / 2, 0.35) &&
      near(Math.abs(beam.end), model.face.length / 2, 0.35)
        ? 2
        : 0;
    const total = seated.length + walled.length + endsClosed;
    if (total < 2) {
      report(context, "beam-column", "error",
        `${model.label}梁枋支承不足：span ${fmt(beam.start)}–${fmt(beam.end)} 只有 ${total} 处落在柱头或墙上`,
        anchor);
    }
  }
}

function checkGable(context: CheckContext, input: StructureSnapshot, side: StructureFace): void {
  for (const column of side.columns) {
    if (column.headroom === undefined) continue;
    const anchor = anchorAt(side, column.x, column.head);
    if (column.head > column.headroom + TIGHT) {
      report(context, "gable", "error",
        `山墙柱顶穿透屋面：z=${fmt(column.x)} 柱顶 ${fmt(column.head)} 屋面底 ${fmt(column.headroom)}`,
        anchor);
    } else if (column.head < side.wallHead - 0.05) {
      report(context, "gable", "error",
        `山墙柱顶未到墙头：z=${fmt(column.x)} 柱顶 ${fmt(column.head)} 墙头 ${fmt(side.wallHead)}`,
        anchor);
    }
  }
  const { form, gableInfill, ridgeUnderside } = input.roof;
  const closed = form === "gable" || form === "overhang" || form === "lean-to";
  const anchor: [number, number, number] = [0, input.eave.slabTop, 0];
  if (!closed) {
    if (gableInfill) {
      report(context, "gable", "warn",
        `四坡顶多出一片山墙填板：${fmt(gableInfill.base)}–${fmt(gableInfill.apex)}`, anchor);
    }
    return;
  }
  if (!gableInfill) {
    report(context, "gable", "error",
      `${form === "lean-to" ? "单坡" : "悬山"}屋顶缺山墙填板：板底应到 ${fmt(input.eave.slabTop)}、板顶应到 ${fmt(ridgeUnderside)}`,
      anchor);
    return;
  }
  if (!near(gableInfill.base, input.eave.slabTop, 0.02)) {
    report(context, "gable", "error",
      `山墙填板板底与檐口板底脱开：板底 ${fmt(gableInfill.base)} 檐口板顶 ${fmt(input.eave.slabTop)}`,
      anchor);
  }
  if (!near(gableInfill.apex, ridgeUnderside, 0.02)) {
    report(context, "gable", "error",
      `山墙填板板顶与屋面底不闭合：板顶 ${fmt(gableInfill.apex)} 屋脊板底 ${fmt(ridgeUnderside)}`,
      [0, gableInfill.apex, 0]);
  }
}

function checkEave(context: CheckContext, input: StructureSnapshot): void {
  const { eave, roof } = input;
  const anchor: [number, number, number] = [0, eave.stripCentre, eave.halfDepth];
  const thickness = eave.slabTop - eave.slabBottom;
  if (thickness <= TIGHT) {
    report(context, "eave", "error",
      `檐口板厚不为正：板顶 ${fmt(eave.slabTop)} 板底 ${fmt(eave.slabBottom)}`, anchor);
  }
  if (!near(eave.stripHeight, thickness, TIGHT)) {
    report(context, "eave", "error",
      `檐口条高度与板厚不符：条高 ${fmt(eave.stripHeight)} 板厚 ${fmt(thickness)}`, anchor);
  }
  const centre = (eave.slabTop + eave.slabBottom) / 2;
  if (!near(eave.stripCentre, centre, TIGHT)) {
    report(context, "eave", "error",
      `檐口条中心不在板中：条心 ${fmt(eave.stripCentre)} 板中 ${fmt(centre)}`, anchor);
  }
  const expectedStrips = roof.form === "lean-to" ? 1 : 2;
  if (roof.strips.length !== expectedStrips) {
    report(context, "eave", "error",
      `檐口条数量不符：${roof.strips.length} 条，${roof.form} 需要 ${expectedStrips} 条`, anchor);
  }
  for (const strip of roof.strips) {
    if (!near(strip.y, eave.stripCentre, TIGHT)) {
      report(context, "eave", "error",
        `${strip.face === "front" ? "前檐" : "后檐"}檐口标高不一致：条心 ${fmt(strip.y)} 其余 ${fmt(eave.stripCentre)}`,
        [0, strip.y, strip.face === "front" ? eave.halfDepth : -eave.halfDepth]);
    }
    if (!near(strip.height, eave.stripHeight, TIGHT)) {
      report(context, "eave", "error",
        `${strip.face === "front" ? "前檐" : "后檐"}檐口条高不一致：${fmt(strip.height)} 其余 ${fmt(eave.stripHeight)}`,
        [0, strip.y, strip.face === "front" ? eave.halfDepth : -eave.halfDepth]);
    }
  }
  if (!near(roof.tileCapY, eave.stripCentre, TIGHT)) {
    report(context, "eave", "error",
      `瓦当滴水未贴檐口条：瓦心 ${fmt(roof.tileCapY)} 条心 ${fmt(eave.stripCentre)}`,
      [0, roof.tileCapY, eave.halfDepth]);
  }
}

function checkRoof(context: CheckContext, input: StructureSnapshot): void {
  const { roof, ridge, eave, bodyTop } = input;
  const thickness = eave.slabTop - eave.slabBottom;
  if (!near(roof.roofTop - roof.ridgeUnderside, thickness, TIGHT)) {
    report(context, "roof", "error",
      `屋面厚度与檐口板厚不符：脊顶 ${fmt(roof.roofTop)} 脊底 ${fmt(roof.ridgeUnderside)} 差 ${fmt(roof.roofTop - roof.ridgeUnderside)}，檐口板厚 ${fmt(thickness)}`,
      [0, roof.roofTop, 0]);
  }
  if (!near(roof.roofTop - bodyTop, roof.rise, GAP)) {
    report(context, "roof", "error",
      `屋脊高度与举高不符：脊顶 ${fmt(roof.roofTop)} 檐口板顶 ${fmt(bodyTop)} 举高 ${fmt(roof.rise)} 相差 ${fmt(roof.roofTop - bodyTop - roof.rise)}`,
      [0, roof.roofTop, 0]);
  }
  if (roof.form === "lean-to") {
    if (ridge) {
      report(context, "roof", "warn",
        `单坡顶不应有正脊：脊心 ${fmt(ridge.y)}`, [0, ridge.y, 0]);
    }
    const highEdge = roof.highEdge;
    if (highEdge === undefined) {
      report(context, "roof", "error",
        `单坡顶后墙带缺失：没有承托高边的墙顶`, [0, roof.roofTop, -input.depth / 2]);
    } else if (highEdge > roof.roofTop + TIGHT || highEdge < roof.roofTop - thickness - 0.2) {
      report(context, "roof", "error",
        `单坡顶高边未贴屋面底：后墙带顶 ${fmt(highEdge)} 屋面底 ${fmt(roof.roofTop - thickness)}`,
        [0, highEdge, -input.depth / 2]);
    }
    return;
  }
  if (!ridge) {
    report(context, "roof", "error",
      `${roof.form}屋顶缺正脊：脊心应落在 ${fmt(roof.roofTop)}`, [0, roof.roofTop, 0]);
    return;
  }
  if (ridge.y - ridge.height / 2 > roof.roofTop + TIGHT) {
    report(context, "roof", "error",
      `正脊悬空：脊底 ${fmt(ridge.y - ridge.height / 2)} 高于屋面顶 ${fmt(roof.roofTop)}`,
      [0, ridge.y, 0]);
  } else if (ridge.y + ridge.height / 2 < roof.roofTop - TIGHT) {
    report(context, "roof", "error",
      `正脊沉入屋面：脊顶 ${fmt(ridge.y + ridge.height / 2)} 低于屋面顶 ${fmt(roof.roofTop)}`,
      [0, ridge.y, 0]);
  }
  if (ridge.length <= TIGHT) {
    report(context, "roof", "error", `正脊长度为零：${fmt(ridge.length)}`, [0, ridge.y, 0]);
  }
}

function checkStoreys(context: CheckContext, input: StructureSnapshot): void {
  const levels = input.storeys;
  const anchor: [number, number, number] = [0, input.plinthTop, 0];
  if (levels.length !== input.floors + 1) {
    report(context, "multi-storey", "error",
      `楼层标高数量不符：${levels.length} 段，${input.floors} 层需要 ${input.floors + 1} 段`, anchor);
  }
  if (levels.length === 0) return;
  if (!near(levels[0], input.plinthTop, GAP)) {
    report(context, "multi-storey", "error",
      `首层标高不在台基面：${fmt(levels[0])} 台基面 ${fmt(input.plinthTop)}`, anchor);
  }
  for (let index = 1; index < levels.length; index += 1) {
    if (levels[index] <= levels[index - 1] + TIGHT) {
      report(context, "multi-storey", "error",
        `楼层标高不递增：第 ${index} 段 ${fmt(levels[index])} ≤ 第 ${index - 1} 段 ${fmt(levels[index - 1])}`,
        [0, levels[index], 0]);
    }
  }
  if (!near(levels[levels.length - 1], input.eavePostTop, GAP)) {
    report(context, "multi-storey", "error",
      `顶层标高未落到檐柱头：${fmt(levels[levels.length - 1])} 檐柱头 ${fmt(input.eavePostTop)}`,
      [0, levels[levels.length - 1], 0]);
  }
  const expectedBands = Math.max(0, input.floors - 1);
  if (input.bands.length !== expectedBands) {
    report(context, "multi-storey", "error",
      `楼层面貌不符：${input.bands.length} 段，${input.floors} 层需要 ${expectedBands} 段`,
      [0, input.eavePostTop, 0]);
  }
  for (const band of input.bands) {
    if (band.top <= band.bottom + TIGHT) {
      report(context, "multi-storey", "error",
        `楼层墙高不为正：${fmt(band.bottom)}–${fmt(band.top)}`, [0, band.bottom, 0]);
    }
    const seating = input.front.beams.filter((beam) => near(beamTop(beam), band.bottom, 0.012));
    if (seating.length === 0) {
      report(context, "multi-storey", "error",
        `楼层未落在梁上：${fmt(band.bottom)} 之下没有梁顶`, [0, band.bottom, 0]);
    }
    for (const column of band.front.columns) {
      const carried = input.front.columns.some((ground) => near(ground.x, column.x, 0.001));
      if (!carried) {
        report(context, "multi-storey", "error",
          `上层柱网未落在下层柱位：x=${fmt(column.x)} 附近没有通高柱`,
          anchorAt(input.front, column.x, column.foot));
      }
      if (column.head > band.top + GAP) {
        report(context, "multi-storey", "error",
          `上层柱顶穿出本层墙头：x=${fmt(column.x)} 柱顶 ${fmt(column.head)} 墙头 ${fmt(band.top)}`,
          anchorAt(input.front, column.x, column.head));
      }
    }
    for (const opening of band.front.openings) {
      if (opening.bottom < band.bottom - GAP || opening.top > band.top + GAP) {
        report(context, "multi-storey", "error",
          `上层洞口超出本层：洞 ${fmt(opening.bottom)}–${fmt(opening.top)} 层 ${fmt(band.bottom)}–${fmt(band.top)}`,
          anchorAt(input.front, (opening.start + opening.end) / 2, opening.bottom));
      }
    }
  }
}

function evaluate(input: StructureSnapshot, buildingId: string | undefined): Violation[] {
  const context: CheckContext = { violations: [] };
  if (buildingId !== undefined) context.buildingId = buildingId;
  const front = faceModel("前檐", input.front, input.bands, "front");
  const rear = faceModel("后檐", input.rear, input.bands, "rear");
  const side = faceModel("山面", input.side, [], "front");
  for (const model of [front, rear, side]) {
    checkColumnFeet(context, model, input.plinthTop);
    checkColumnHeads(context, model);
    checkColumnOpenings(context, model);
    checkWalls(context, model, input.plinthTop);
    checkBeams(context, model);
  }
  checkEaveClosure(context, front, input.roof.frontUnderside);
  checkEaveClosure(context, rear, input.roof.rearUnderside);
  checkGable(context, input, input.side);
  checkEave(context, input);
  checkRoof(context, input);
  checkStoreys(context, input);
  return context.violations;
}

export function checkStreetBuilding(input: StreetStructureInput): Violation[] {
  return evaluate(input, input.buildingId);
}

export function checkCompoundBlock(input: BlockStructureInput): Violation[] {
  return evaluate(input, input.buildingId);
}
