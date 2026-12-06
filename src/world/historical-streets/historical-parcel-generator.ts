import type { Bridge, Parcel, RoadNetwork, TownProp } from "../types";
import type { TownConfig } from "../config";
import type { HistoricalArchetype } from "../../data/styles/northern-song/architecture-config";
import type { StreetClass } from "../../data/styles/northern-song/street-config";
import { polygonAbsArea, polygonCentroid } from "../coordinates";
import { seededRandom } from "../../core/random";
import type { PlannedBlock } from "./historical-block-generator";
import { findRoadAlong, primaryFrontage } from "./historical-block-generator";

// 汴京 shopfronts are one to three bays wide (4–8 m), not modern retail blocks.
const MIN_STRIP = 5.6;
const MAX_STRIP = 8.4;

/**
 * A riverfront row is a second, shallower frontage cut from the river edge of a
 * block. It gives the water a continuous shop wall instead of the backs of
 * lots whose doors face an inland street.
 */
const RIVERFRONT_DEPTH = 8.8;
const RIVERFRONT_MIN_STRIP = 9.4;
const RIVERFRONT_MAX_STRIP = 12.4;
const RIVERFRONT_SETBACK = 0.12;
/** A bridge-foot 酒楼 needs a frontage wide enough for its bays and signboard. */
const BRIDGEHEAD_LOT = 13.2;
const BRIDGEHEAD_RADIUS = 34;

/** Landmark footprints are wider than any shop strip; each gets a reserved lot. */
export const LANDMARK_LOTS: ReadonlyArray<{ archetype: HistoricalArchetype; frontage: number }> = [
  { archetype: "yamen", frontage: Number.POSITIVE_INFINITY },
  { archetype: "temple", frontage: Number.POSITIVE_INFINITY },
  { archetype: "courtyard-mansion", frontage: Number.POSITIVE_INFINITY },
  { archetype: "school", frontage: Number.POSITIVE_INFINITY },
];

export interface FrontageParcel {
  parcel: Parcel;
  side: 0 | 1 | 2 | 3;
  /** Frontage length along the street. */
  frontage: number;
  /** Set when this lot was reserved for a compound landmark. */
  landmark?: HistoricalArchetype;
  /** This lot opens onto the riverside street, not the block's inland street. */
  riverfront?: boolean;
  /** A wide riverfront lot at a bridge foot, suitable for a tall restaurant. */
  bridgehead?: boolean;
  /** Street class of the road this lot fronts. */
  streetClass?: StreetClass;
}

/**
 * Cut each block into strips that run back from its principal street. That is
 * how a Song-dynasty commercial row was actually held: a narrow shop front on
 * the street and a courtyard behind it.
 *
 * River blocks get a shallow second row along the water before the inland
 * strips are cut, so the river sees a continuous commercial frontage. The row
 * takes its depth out of the block, not out of the street.
 *
 * Six blocks are reserved first: the civic blocks take the yamen and the
 * temple whole, two park blocks give mansions their gardens, the largest
 * residential block becomes a walled compound, and the school takes a
 * commercial block. A 20 m compound cannot be cut from 8 m shop strips.
 */
export function generateHistoricalParcels(
  config: TownConfig,
  planned: PlannedBlock[],
  network: RoadNetwork,
  bridges: Bridge[] = []
): FrontageParcel[] {
  const rng = seededRandom(`${config.seed}:northern-song:parcels`);
  const landmarks = assignLandmarkBlocks(planned);
  const result: FrontageParcel[] = [];
  let seq = 0;

  const emit = (
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
    start: number,
    width: number,
    options: {
      side: 0 | 1 | 2 | 3;
      roadId: string | null;
      streetClass: StreetClass;
      landmark?: HistoricalArchetype;
      riverfront?: boolean;
      bridgehead?: boolean;
    }
  ): void => {
    const alongX = options.side === 0 || options.side === 2;
    const polygon = alongX
      ? [
          { x: bounds.minX + start, z: bounds.minZ },
          { x: bounds.minX + start + width, z: bounds.minZ },
          { x: bounds.minX + start + width, z: bounds.maxZ },
          { x: bounds.minX + start, z: bounds.maxZ },
        ]
      : [
          { x: bounds.minX, z: bounds.minZ + start },
          { x: bounds.maxX, z: bounds.minZ + start },
          { x: bounds.maxX, z: bounds.minZ + start + width },
          { x: bounds.minX, z: bounds.minZ + start + width },
        ];
    const parcel: Parcel = {
      id: `parcel-${(seq++).toString().padStart(4, "0")}`,
      blockId: "",
      polygon,
      center: polygonCentroid(polygon),
      area: polygonAbsArea(polygon),
      zone: options.riverfront ? "commercial" : "residential",
      setback: options.riverfront ? RIVERFRONT_SETBACK : 1.2,
      frontageRoadId: options.roadId ?? undefined,
    };
    result.push({
      parcel,
      side: options.side,
      frontage: width,
      landmark: options.landmark,
      riverfront: options.riverfront,
      bridgehead: options.bridgehead,
      streetClass: options.streetClass,
    });
  };

  for (const plan of planned) {
    const rect = plan.rect;
    const landmark = landmarks.get(plan.block.id);
    const riverfrontFrontage = plan.frontages.find(
      (frontage) => frontage.streetClass === "riverside" && (frontage.side === 0 || frontage.side === 2)
    );
    const inlandRect = { ...rect };

    if (riverfrontFrontage && !landmark) {
      const roadId = findRoadAlong(network, riverfrontFrontage);
      const zMin = riverfrontFrontage.side === 0 ? rect.maxZ - RIVERFRONT_DEPTH : rect.minZ;
      const zMax = riverfrontFrontage.side === 0 ? rect.maxZ : rect.minZ + RIVERFRONT_DEPTH;
      let cursorX = rect.minX;
      const bridgeXs = bridges.map((bridge) => bridge.center.x);
      while (rect.maxX - cursorX > 0.01) {
        const remaining = rect.maxX - cursorX;
        const probe = cursorX + Math.min(remaining, BRIDGEHEAD_LOT) / 2;
        const nearBridge = bridgeXs.some((x) => Math.abs(x - probe) < BRIDGEHEAD_RADIUS);
        let width =
          nearBridge && remaining >= BRIDGEHEAD_LOT
            ? BRIDGEHEAD_LOT
            : RIVERFRONT_MIN_STRIP + rng() * (RIVERFRONT_MAX_STRIP - RIVERFRONT_MIN_STRIP);
        if (width > remaining) width = remaining;
        // Absorb a short remainder instead of leaving a sliver of frontage.
        if (remaining - width < MIN_STRIP) width = remaining;
        emit(
          { minX: cursorX, maxX: cursorX + width, minZ: zMin, maxZ: zMax },
          0,
          width,
          {
            side: riverfrontFrontage.side,
            roadId,
            streetClass: "riverside",
            riverfront: true,
            bridgehead: nearBridge && width >= 11,
          }
        );
        cursorX += width;
      }

      if (riverfrontFrontage.side === 0) inlandRect.maxZ -= RIVERFRONT_DEPTH;
      else inlandRect.minZ += RIVERFRONT_DEPTH;
    }

    const rearFrontages = plan.frontages.filter((frontage) => frontage !== riverfrontFrontage);
    const inlandFrontage = primaryFrontage(rearFrontages);
    if (!inlandFrontage) continue;

    const roadId = findRoadAlong(network, inlandFrontage);
    const alongX = inlandFrontage.side === 0 || inlandFrontage.side === 2;
    const length = alongX ? inlandRect.maxX - inlandRect.minX : inlandRect.maxZ - inlandRect.minZ;
    if (length < MIN_STRIP) continue;

    if (landmark) {
      emit(inlandRect, 0, length, {
        side: inlandFrontage.side,
        roadId,
        streetClass: inlandFrontage.streetClass,
        landmark,
      });
      continue;
    }

    const count = Math.max(1, Math.floor(length / MAX_STRIP));
    const widths = splitLength(length, count, rng);
    let cursor = 0;
    for (const width of widths) {
      const bounds = inlandRect;
      if (alongX) {
        emit(
          { minX: bounds.minX + cursor, maxX: bounds.minX + cursor + width, minZ: bounds.minZ, maxZ: bounds.maxZ },
          0,
          width,
          { side: inlandFrontage.side, roadId, streetClass: inlandFrontage.streetClass }
        );
      } else {
        emit(
          { minX: bounds.minX, maxX: bounds.maxX, minZ: bounds.minZ + cursor, maxZ: bounds.minZ + cursor + width },
          0,
          width,
          { side: inlandFrontage.side, roadId, streetClass: inlandFrontage.streetClass }
        );
      }
      cursor += width;
    }
  }

  // The block reference and zone are filled here so the emitter stays generic.
  for (const entry of result) {
    const plan = planned.find((candidate) => {
      const xs = entry.parcel.polygon.map((point) => point.x);
      const zs = entry.parcel.polygon.map((point) => point.z);
      return (
        Math.min(...xs) >= candidate.rect.minX - 0.01 &&
        Math.max(...xs) <= candidate.rect.maxX + 0.01 &&
        Math.min(...zs) >= candidate.rect.minZ - 0.01 &&
        Math.max(...zs) <= candidate.rect.maxZ + 0.01
      );
    });
    if (plan) {
      entry.parcel.blockId = plan.block.id;
      entry.parcel.zone = entry.riverfront ? "commercial" : plan.block.zone;
      plan.block.parcelIds.push(entry.parcel.id);
    }
  }

  return result;
}

/**
 * Reserve one block per landmark. Civic blocks are widest and already zoned
 * for public buildings; the mansion takes a whole park block for its garden,
 * and the school takes the largest commercial block for its lecture hall.
 */
function assignLandmarkBlocks(planned: PlannedBlock[]): Map<string, HistoricalArchetype> {
  const byZone = (zone: PlannedBlock["block"]["zone"]): PlannedBlock[] =>
    planned
      .filter((plan) => plan.block.zone === zone)
      .sort((a, b) => a.block.id.localeCompare(b.block.id));

  const civic = byZone("civic");
  const office = byZone("office");

  const assignments = new Map<string, HistoricalArchetype>();
  const take = (pool: PlannedBlock[], archetype: HistoricalArchetype): void => {
    const block = pool.find((candidate) => !assignments.has(candidate.block.id));
    if (block) assignments.set(block.block.id, archetype);
  };

  take([...civic, ...office], "yamen");
  take([...civic, ...office], "temple");
  // A mansion keeps a garden; park blocks are the only ones already large
  // enough to hold a 20 m compound without eating into the shop strips.
  const parks = byZone("park").sort((a, b) => areaOf(b) - areaOf(a));
  take(parks, "courtyard-mansion");
  take(parks, "courtyard-mansion");
  // One residential block is also deep enough for a walled courtyard; the
  // largest one leaves the narrower house strips untouched.
  const residential = byZone("residential").sort((a, b) => areaOf(b) - areaOf(a));
  take(residential, "courtyard-mansion");
  // A school needs a deep lot for its lecture hall; take the largest
  // commercial block whole rather than squeezing onto a shop strip.
  const commercial = byZone("commercial").sort((a, b) => areaOf(b) - areaOf(a));
  take(commercial, "school");
  return assignments;
}

function areaOf(plan: PlannedBlock): number {
  return (plan.rect.maxX - plan.rect.minX) * (plan.rect.maxZ - plan.rect.minZ);
}

function splitLength(length: number, count: number, rng: () => number): number[] {
  const ideal = length / count;
  const raw: number[] = [];
  let total = 0;
  for (let i = 0; i < count; i++) {
    const w = ideal * (0.82 + rng() * 0.36);
    raw.push(w);
    total += w;
  }
  return raw.map((w) => (w / total) * length);
}

/** Nothing in a parcel may become a stray object on the ground. */
export function assertParcelsInsideBlocks(parcels: Parcel[], blocks: PlannedBlock[]): string[] {
  const errors: string[] = [];
  const byId = new Map(blocks.map((b) => [b.block.id, b]));
  for (const p of parcels) {
    const owner = byId.get(p.blockId);
    if (!owner) {
      errors.push(`parcel ${p.id} references a missing block`);
      continue;
    }
    for (const point of p.polygon) {
      if (point.x < owner.rect.minX - 0.01 || point.x > owner.rect.maxX + 0.01) {
        errors.push(`parcel ${p.id} overflows its block in x`);
        break;
      }
      if (point.z < owner.rect.minZ - 0.01 || point.z > owner.rect.maxZ + 0.01) {
        errors.push(`parcel ${p.id} overflows its block in z`);
        break;
      }
    }
  }
  return errors;
}

export type { TownProp };
