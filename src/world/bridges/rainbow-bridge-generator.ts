import type { Bridge, RiverSystem } from "../types";
import { riverCenterAtX, riverHalfCorridor } from "../river/river-geometry";

/** How far past the water line the timber abutment sits. */
export const ABUTMENT_INSET = 2;

export interface BridgeSpec {
  id: string;
  name: string;
  type: "rainbow" | "flat";
  x: number;
  roadId: string;
  deckWidth?: number;
  /** Crown height above the water line, in metres. */
  rise?: number;
}

/**
 * A woven-timber arch (编木拱) rises in a shallow parabola and carries the deck
 * on interlaced beams; nothing touches the water between the two abutments.
 */
export function generateBridges(river: RiverSystem, specs: BridgeSpec[]): Bridge[] {
  const bridges: Bridge[] = [];

  for (const spec of specs) {
    const c = riverCenterAtX(river, spec.x);
    const halfSpan = river.width / 2 + ABUTMENT_INSET;
    // A plain timber bridge still has to clear navigation, so it keeps a gentle camber.
    const flatRise = Math.max(2.4, river.depth + 0.7);
    const archRise = spec.rise ?? (spec.type === "rainbow" ? clamp(2.6 + river.width * 0.12, 3, 6.5) : flatRise);
    const deckWidth = spec.deckWidth ?? (spec.type === "rainbow" ? 9 : 6);
    const isRainbow = spec.type === "rainbow";

    bridges.push({
      id: spec.id,
      name: spec.name,
      type: spec.type,
      span: halfSpan * 2,
      deckWidth,
      archRise,
      deckHeight: 1.4 + archRise,
      beamCount: isRainbow ? 14 : 0,
      railingHeight: isRainbow ? 1.05 : 0.95,
      timberThickness: isRainbow ? 0.42 : 0.22,
      start: { x: spec.x, z: c.z - halfSpan },
      end: { x: spec.x, z: c.z + halfSpan },
      center: { x: spec.x, z: c.z },
      rotation: Math.PI / 2,
      roadId: spec.roadId,
      piers: [],
      navigationClearance: archRise,
      landmark: isRainbow,
    });
  }

  // The layout may name the landmark itself; keep ids stable regardless of order.
  bridges.sort((a, b) => a.center.x - b.center.x);
  return bridges;
}

/** Deck centre-line elevation above ground at parameter t (0 = start, 1 = end). */
export function bridgeDeckHeight(bridge: Bridge, t: number): number {
  const k = Math.min(1, Math.max(0, t));
  // Rainbow arches carry their camber in woven beams; plain bridges use the same
  // curve with fewer, thicker members, so one deck function serves both.
  return 0.55 + bridge.archRise * (4 * k * (1 - k));
}

/**
 * Interlaced beam pairs of the woven arch. Both families are polygonal chains
 * whose joints land between the other family's joints, which is what makes the
 * arch self-supporting without a centre pier.
 */
export function bridgeBeamSpans(bridge: Bridge): Array<{ family: 0 | 1; from: number; to: number }> {
  const n = bridge.beamCount;
  if (n < 4) return [];
  const spans: Array<{ family: 0 | 1; from: number; to: number }> = [];
  const step = 1 / n;
  for (let i = 0; i < n / 2; i++) {
    const a = i * step * 2;
    // Members stop short of the next joint so the two families read as an
    // interlace instead of one continuous band.
    spans.push({ family: 0, from: a, to: Math.min(1, a + step * 1.6) });
    const b = (i + 0.5) * step * 2;
    if (b < 1) spans.push({ family: 1, from: b, to: Math.min(1, b + step * 1.6) });
  }
  return spans;
}

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

/** Corridor half-width of the river a bridge has to clear. */
export function bridgeRequiredHalfSpan(river: RiverSystem): number {
  return riverHalfCorridor(river);
}
