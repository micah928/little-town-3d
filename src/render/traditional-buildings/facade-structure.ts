export interface FacadeOpening {
  /** Opening interval along the wall's horizontal axis. */
  start: number;
  end: number;
  bottom: number;
  top: number;
}

export interface WallSegment {
  center: number;
  length: number;
  bottom: number;
  height: number;
}

/**
 * Place facade posts on a regular bay grid, then clear the doorway and add
 * jamb supports on its piers. Coordinates are centered on the facade.
 */
export function planFacadeColumns(
  width: number,
  bayCount: number,
  openingWidth: number,
  columnWidth = 0.3,
  supportWidth = 0.44,
  jambInset = 0,
): number[] {
  const halfWidth = width / 2;
  const halfOpening = Math.max(0, Math.min(width, openingWidth)) / 2;
  const halfSupport = Math.max(columnWidth, supportWidth) / 2;
  const columns: number[] = [];

  for (let index = 0; index <= bayCount; index += 1) {
    const x = -halfWidth + (width / bayCount) * index;
    const intersectsOpening = x - halfSupport < halfOpening && x + halfSupport > -halfOpening;
    if (!intersectsOpening) columns.push(x);
  }

  if (halfOpening > 0) {
    const jambX = halfOpening + Math.max(0, jambInset) + halfSupport;
    if (jambX < halfWidth - halfSupport) {
      columns.push(-jambX, jambX);
    }
  }

  return [...new Set(columns.map((x) => Math.round(x * 1000) / 1000))].sort((a, b) => a - b);
}

/** Centre upper-floor windows in the bays that remain clear of post shafts. */
export function planFacadeWindowCenters(
  width: number,
  bayCount: number,
  columns: number[],
  windowWidth: number,
  postWidth = 0.3,
): number[] {
  const halfOpening = windowWidth / 2 + postWidth / 2;
  const tolerance = 0.001;
  const centers: number[] = [];
  for (let index = 0; index < bayCount; index += 1) {
    const center = -width / 2 + (width / bayCount) * (index + 0.5);
    const conflicts = columns.some((column) => Math.abs(center - column) < halfOpening - tolerance);
    if (!conflicts) centers.push(center);
  }
  return centers;
}

/** Split a wall around rectangular openings instead of covering them with trim. */
export function wallSegmentsAroundOpenings(
  wallLength: number,
  wallBottom: number,
  wallTop: number,
  openings: FacadeOpening[],
): WallSegment[] {
  const start = -wallLength / 2;
  const end = wallLength / 2;
  const sorted = openings
    .map((opening) => ({
      start: Math.max(start, Math.min(end, opening.start)),
      end: Math.max(start, Math.min(end, opening.end)),
      bottom: Math.max(wallBottom, Math.min(wallTop, opening.bottom)),
      top: Math.max(wallBottom, Math.min(wallTop, opening.top)),
    }))
    .filter((opening) => opening.end - opening.start > 0.001 && opening.top - opening.bottom > 0.001)
    .sort((a, b) => a.start - b.start);

  const segments: WallSegment[] = [];
  const add = (segmentStart: number, segmentEnd: number, bottom: number, top: number) => {
    if (segmentEnd - segmentStart <= 0.001 || top - bottom <= 0.001) return;
    segments.push({
      center: (segmentStart + segmentEnd) / 2,
      length: segmentEnd - segmentStart,
      bottom,
      height: top - bottom,
    });
  };

  let cursor = start;
  for (const opening of sorted) {
    if (opening.start < cursor - 0.001) continue;
    add(cursor, opening.start, wallBottom, wallTop);
    add(opening.start, opening.end, wallBottom, opening.bottom);
    add(opening.start, opening.end, opening.top, wallTop);
    cursor = opening.end;
  }
  add(cursor, end, wallBottom, wallTop);
  return segments;
}

export interface DoorFrameClearance {
  /** Centre of the jamb frame, measured from the facade centre. */
  frameX: number;
  /** Centre of the support post that carries the lintel beside the doorway. */
  supportX: number;
  /** Offset to hand to planFacadeColumns so its jamb post clears the frame. */
  jambInset: number;
}

/**
 * Door frames and the posts that support the lintel beside them used to be
 * placed from independent offsets, so the frame was buried inside the post.
 * Both now come from one clearance so the gap between them is explicit.
 */
export function planDoorFrameClearance(
  doorWidth: number,
  frameWidth: number,
  supportWidth: number,
  gap = 0.02,
): DoorFrameClearance {
  const halfDoor = Math.max(0, doorWidth) / 2;
  return {
    frameX: halfDoor + frameWidth / 2,
    supportX: halfDoor + frameWidth + gap + supportWidth / 2,
    jambInset: frameWidth + gap,
  };
}

/** Space the side-wall posts on a bay rhythm instead of at fixed thirds. */
export function planGablePosts(depth: number, spacing: number): number[] {
  const span = Math.max(0.001, depth);
  const bays = Math.max(1, Math.round(span / Math.max(0.6, spacing)));
  const posts: number[] = [];
  for (let index = 0; index <= bays; index += 1) {
    posts.push(Math.round((-span / 2 + (span / bays) * index) * 1000) / 1000);
  }
  return posts;
}

export interface EaveLevels {
  /** Top of the roof slab, which is where the slab itself is placed. */
  slabTop: number;
  /** Underside of the slab: walls, posts and bracket sets stop here. */
  slabBottom: number;
  /** Centre of the eave strip and of the tile caps, both riding the slab edge. */
  stripCentre: number;
  /** Height of the eave strip, equal to the slab thickness. */
  stripHeight: number;
}

/**
 * One eave line for wall top, slab underside, eave strip and tile caps. The
 * facade used to carry five different heights on the same eave, which is why
 * the strip sat on the wall while the slab floated 0.24 m above it.
 */
export function eaveLineLevels(bodyTop: number, roofThickness: number): EaveLevels {
  const thickness = Math.max(0.01, roofThickness);
  return {
    slabTop: bodyTop,
    slabBottom: bodyTop - thickness,
    stripCentre: bodyTop - thickness / 2,
    stripHeight: thickness,
  };
}

export interface FacadeWindow {
  center: number;
  width: number;
}

/**
 * Upper-storey windows sit in the clear span between two posts. An equal bay
 * subdivision put a window on top of the jamb post of the storey below — the
 * classic post-through-window defect — so the openings are derived from the
 * column grid instead: every post stays outside every window.
 */
export function planFacadeWindowsBetweenColumns(
  columns: number[],
  maxWidth: number,
  columnWidth = 0.3,
  minGap = 0.5,
  edge = 0.06,
  minWidth = 0.5,
): FacadeWindow[] {
  const sorted = [...columns].sort((a, b) => a - b);
  const cap = Math.max(minWidth, maxWidth);
  const windows: FacadeWindow[] = [];
  for (let index = 1; index < sorted.length; index += 1) {
    const clear = sorted[index] - sorted[index - 1] - columnWidth - 2 * edge;
    if (clear < minWidth) continue;
    const count = Math.max(1, Math.floor((clear + minGap) / (cap + minGap)));
    const width = Math.min(cap, (clear - (count - 1) * minGap) / count);
    if (width < minWidth) continue;
    const slack = (clear - (count * width + (count - 1) * minGap)) / 2;
    const start = sorted[index - 1] + columnWidth / 2 + edge + slack;
    for (let slot = 0; slot < count; slot += 1) {
      windows.push({
        center: Math.round((start + width / 2 + slot * (width + minGap)) * 1000) / 1000,
        width: Math.round(width * 1000) / 1000,
      });
    }
  }
  return windows;
}

/**
 * Floor levels of a multi-storey street building. Every storey is one lift
 * above the platform; the top level is the eave head, so the shortfall caused
 * by the eave beam is shared evenly instead of piling onto the top storey.
 */
export function planStoreys(groundTop: number, eaveTop: number, floors: number, floorHeight: number): number[] {
  const count = Math.max(1, Math.round(floors));
  const room = Math.max(1, eaveTop - groundTop);
  const lift = Math.min(Math.max(0.8, floorHeight), room / count);
  const levels: number[] = [];
  for (let index = 0; index < count; index += 1) {
    levels.push(Math.round((groundTop + lift * index) * 1000) / 1000);
  }
  levels.push(Math.round(eaveTop * 1000) / 1000);
  return levels;
}

/** Find structural posts that collide with a doorway or window opening. */
export function facadeColumnOpeningConflicts(
  columns: number[],
  columnWidth: number,
  openings: FacadeOpening[],
): number[] {
  const radius = columnWidth / 2;
  const tolerance = 0.001;
  return columns.filter((column) =>
    openings.some(
      (opening) => column + radius > opening.start + tolerance && column - radius < opening.end - tolerance,
    ),
  );
}
