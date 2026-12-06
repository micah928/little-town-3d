import type { Building, Bridge, RiverDock, RiverSystem, RoadNetwork } from "../types";
import type {
  FrontageKind,
  FrontageMetrics,
  FrontagePlan,
  FrontageRowLot,
  FrontageSegment,
  RiverBank,
} from "./frontage-types";

/** Half-width of the paved bridge foot, which is a legal opening in the row. */
export const BRIDGE_PLAZA_HALF = 7;
/** Frontage left clear between a shop and the water, per the brief. */
export const RIVER_SETBACK = 1;
/** Deepest gallery the row may hang over the promenade. */
export const GALLERY_MAX = 1.15;
/** Openings narrower than this are seams between neighbours, not gaps. */
const GAP_TOLERANCE = 0.5;

interface Span {
  start: number;
  end: number;
}

export interface FrontageInput {
  buildings: Building[];
  /** Every riverfront lot the parcel generator cut, whether built on or not. */
  lots: FrontageRowLot[];
  docks: RiverDock[];
  bridges: Bridge[];
  /** Streets are what legitimately breaks the row; without them every crossing reads as a hole. */
  roads: RoadNetwork;
  river: RiverSystem;
}

/** North is −Z, the convention RiverDock.side already uses. */
function bankOf(z: number, x: number, river: RiverSystem): RiverBank {
  return z < riverZAt(river, x) ? "north" : "south";
}

/** Height of the river centre-line at a given X, read off the polyline. */
export function riverZAt(river: RiverSystem, x: number): number {
  const points = river.centerline;
  if (points.length === 0) return 0;
  if (points.length === 1) return points[0].z;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    const lo = Math.min(a.x, b.x);
    const hi = Math.max(a.x, b.x);
    if (x < lo || x > hi) continue;
    const dx = b.x - a.x;
    if (Math.abs(dx) < 1e-6) return (a.z + b.z) / 2;
    return a.z + ((b.z - a.z) * (x - a.x)) / dx;
  }
  let best = points[0];
  let bestDistance = Infinity;
  for (const point of points) {
    const distance = Math.abs(point.x - x);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = point;
    }
  }
  return best.z;
}

function merge(spans: Span[]): Span[] {
  const sorted = spans.filter((s) => s.end - s.start > 1e-6).sort((a, b) => a.start - b.start);
  const out: Span[] = [];
  for (const span of sorted) {
    const last = out[out.length - 1];
    if (last && span.start <= last.end + 1e-6) {
      last.end = Math.max(last.end, span.end);
      continue;
    }
    out.push({ ...span });
  }
  return out;
}

function clip(spans: Span[], to: Span[]): Span[] {
  const out: Span[] = [];
  for (const span of spans) {
    for (const bound of to) {
      const start = Math.max(span.start, bound.start);
      const end = Math.min(span.end, bound.end);
      if (end - start > 1e-6) out.push({ start, end });
    }
  }
  return merge(out);
}

function subtract(spans: Span[], cut: Span[]): Span[] {
  let out = merge(spans);
  for (const hole of merge(cut)) {
    const next: Span[] = [];
    for (const span of out) {
      if (hole.end <= span.start || hole.start >= span.end) {
        next.push(span);
        continue;
      }
      if (hole.start > span.start) next.push({ start: span.start, end: hole.start });
      if (hole.end < span.end) next.push({ start: hole.end, end: span.end });
    }
    out = next;
  }
  return out;
}

function lengthOf(spans: Span[]): number {
  return round(spans.reduce((sum, span) => sum + (span.end - span.start), 0), 3);
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/**
 * Measure the river's public face: which stretches are shopfronts, which are
 * the legal openings (bridge feet, dock passages), and whether the row reads as
 * one continuous wall. Also decides how far each shop may hang a gallery over
 * the promenade without touching the water.
 */
export function buildFrontagePlan(input: FrontageInput): FrontagePlan {
  const { buildings, lots, docks, bridges, roads, river } = input;

  const segments: FrontageSegment[] = [];
  const metrics: FrontageMetrics[] = [];
  let seq = 0;
  const nextId = () => `frontage-${(seq++).toString().padStart(4, "0")}`;

  const banks: RiverBank[] = ["north", "south"];
  for (const bank of banks) {
    const bankLots = lots.filter((lot) => bankOf(lot.centerZ, (lot.startX + lot.endX) / 2, river) === bank);
    if (bankLots.length === 0) continue;
    const lotSpans = merge(bankLots.map((lot) => ({ start: lot.startX, end: lot.endX })));
    // The row is measured as one stretch from its first lot to its last, so a
    // bridge foot or a street crossing between two lots still reads as part of
    // the frontage instead of quietly leaving the denominator.
    const envelope: Span[] = [
      {
        start: Math.min(...lotSpans.map((span) => span.start)),
        end: Math.max(...lotSpans.map((span) => span.end)),
      },
    ];

    const commerce: FrontageSegment[] = [];
    for (const building of buildings) {
      if (!building.historical?.riverfront) continue;
      if (bankOf(building.position.z, building.position.x, river) !== bank) continue;
      const startX = round(building.position.x - building.width / 2, 3);
      const endX = round(building.position.x + building.width / 2, 3);
      commerce.push({
        id: nextId(),
        bank,
        kind: "commerce",
        startX,
        endX,
        length: round(endX - startX, 3),
        buildingId: building.id,
        parcelId: building.parcelId,
        archetype: building.historical.archetype,
        floors: building.floors,
        height: building.height,
        entranceX: round(building.entrance.x, 3),
        z: round(building.position.z, 3),
        active: building.historical.economyEnabled !== false,
      });
      building.historical.galleryDepth = galleryDepthFor(building, river);
    }
    commerce.sort((a, b) => a.startX - b.startX);

    const occupiedSpans = merge(commerce.map((segment) => ({ start: segment.startX, end: segment.endX })));

    // Openings the brief says must not count against the row: the bridge feet,
    // the dock passages, and the streets that run down to the water. Each is
    // labelled where it is generated, so a wide bridge plaza is never mistaken
    // for the narrow dock that happens to sit inside it.
    const legal: Array<{ span: Span; kind: FrontageKind }> = [];
    for (const bridge of bridges) {
      legal.push({
        span: { start: bridge.center.x - BRIDGE_PLAZA_HALF, end: bridge.center.x + BRIDGE_PLAZA_HALF },
        kind: "bridge-plaza",
      });
    }
    for (const dock of docks) {
      if (bankOf(dock.position.z, dock.position.x, river) !== bank) continue;
      legal.push({
        span: { start: dock.position.x - dock.width / 2, end: dock.position.x + dock.width / 2 },
        kind: "dock-passage",
      });
    }
    const rowZ = bankLots.reduce((total, lot) => total + lot.centerZ, 0) / bankLots.length;
    for (const edge of roads.edges) {
      for (let i = 0; i + 1 < edge.points.length; i++) {
        const a = edge.points[i];
        const b = edge.points[i + 1];
        if ((a.z - rowZ) * (b.z - rowZ) > 0) continue;
        const dz = b.z - a.z;
        const t = Math.abs(dz) < 1e-6 ? 0 : (rowZ - a.z) / dz;
        const x = a.x + (b.x - a.x) * t;
        legal.push({ span: { start: x - edge.width / 2, end: x + edge.width / 2 }, kind: "open-space" });
      }
    }

    // A wide bridge plaza contains a narrow dock passage and the street that
    // feeds it; claim the widest reading first so the segments stay disjoint
    // and no metre of bank is counted twice.
    const PRIORITY: FrontageKind[] = ["bridge-plaza", "dock-passage", "open-space"];
    const openSpans: Array<{ span: Span; kind: FrontageKind }> = [];
    const claimed: Span[] = [];
    for (const kind of PRIORITY) {
      const spans = legal.filter((entry) => entry.kind === kind).map((entry) => entry.span);
      for (const piece of subtract(clip(spans, envelope), [...occupiedSpans, ...claimed])) {
        // A sliver under the tolerance is a seam between neighbours, not a passage.
        if (piece.end - piece.start <= GAP_TOLERANCE) continue;
        openSpans.push({ span: piece, kind });
        claimed.push(piece);
      }
    }
    const legalSpans = merge(claimed);
    const remainder = subtract(envelope, [...occupiedSpans, ...legalSpans]);
    const gaps = remainder.filter((span) => span.end - span.start > GAP_TOLERANCE);
    const seams = remainder.filter((span) => span.end - span.start <= GAP_TOLERANCE);
    for (const span of gaps) openSpans.push({ span, kind: "gap" });

    for (const { span, kind } of openSpans.sort((a, b) => a.span.start - b.span.start)) {
      segments.push({
        id: nextId(),
        bank,
        kind,
        startX: round(span.start, 3),
        endX: round(span.end, 3),
        length: round(span.end - span.start, 3),
        z: round(rowZ, 3),
      });
    }
    segments.push(...commerce);

    const availableLength = lengthOf(envelope);
    const openSpaceLength = lengthOf(legalSpans);
    const occupiedLength = lengthOf(clip(occupiedSpans, envelope));
    const activeCommercialLength = lengthOf(
      clip(merge(commerce.filter((c) => c.active).map((c) => ({ start: c.startX, end: c.endX }))), envelope)
    );
    const denominator = availableLength - openSpaceLength;
    metrics.push({
      bank,
      availableLength,
      occupiedLength,
      activeCommercialLength,
      openSpaceLength,
      gapLength: lengthOf(gaps),
      gapCount: gaps.length,
      seamLength: lengthOf(seams),
      continuityRatio: denominator > 1e-6 ? round(occupiedLength / denominator, 4) : 0,
      activeCommercialRatio: denominator > 1e-6 ? round(activeCommercialLength / denominator, 4) : 0,
      segments: commerce.length,
    });
  }

  const sum = (pick: (row: FrontageMetrics) => number) => round(metrics.reduce((total, row) => total + pick(row), 0), 3);
  const availableLength = sum((row) => row.availableLength);
  const openSpaceLength = sum((row) => row.openSpaceLength);
  const ratio = (value: number) => (availableLength - openSpaceLength > 1e-6 ? round(value / (availableLength - openSpaceLength), 4) : 0);

  return {
    segments,
    banks: metrics,
    availableLength,
    occupiedLength: sum((row) => row.occupiedLength),
    activeCommercialLength: sum((row) => row.activeCommercialLength),
    openSpaceLength,
    gapLength: sum((row) => row.gapLength),
    gapCount: metrics.reduce((total, row) => total + row.gapCount, 0),
    seamLength: sum((row) => row.seamLength),
    continuityRatio: ratio(sum((row) => row.occupiedLength)),
    activeCommercialRatio: ratio(sum((row) => row.activeCommercialLength)),
  };
}

/**
 * How far this shop's front may hang over the promenade: the gap between its
 * front wall and the water, minus the one-metre setback the brief requires.
 * Shops that face away from the river get no gallery at all.
 */
function galleryDepthFor(building: Building, river: RiverSystem): number {
  const facingX = Math.sin(building.rotation);
  const facingZ = Math.cos(building.rotation);
  const frontX = building.position.x + facingX * (building.depth / 2);
  const frontZ = building.position.z + facingZ * (building.depth / 2);
  const waterZ = riverZAt(river, frontX);
  const towardsRiver = Math.sign(waterZ - building.position.z);
  if (towardsRiver === 0 || Math.sign(facingZ) !== towardsRiver) return 0;
  const clearance = Math.abs(frontZ - waterZ) - river.width / 2;
  return round(Math.min(GALLERY_MAX, Math.max(0, clearance - RIVER_SETBACK)), 3);
}
