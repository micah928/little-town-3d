import type { CityEventCategory } from "../../simulation/events/event-types";

/** One small, festival-specific prop placed around the live venue. */
export type FestivalSignatureKind =
  | "reunion-table"
  | "door-god"
  | "red-envelope"
  | "riddle-card"
  | "sky-lantern"
  | "dragon-flag"
  | "zongzi"
  | "mooncake"
  | "chrysanthemum"
  | "kite"
  | "willow"
  | "needle-basket"
  | "fruit"
  | "river-lantern"
  | "paper-boat"
  | "dogwood"
  | "dumpling";

export interface FestivalSignature {
  eventId: string;
  kind: FestivalSignatureKind;
  x: number;
  z: number;
  rotation: number;
}

export const SIGNATURE_LIMIT = 60;

const LIVE = new Set(["active", "peak", "winding-down"]);

const SIGNATURES: Record<string, FestivalSignatureKind[]> = {
  "new-years-eve": ["reunion-table", "red-envelope", "door-god"],
  "new-year": ["door-god", "red-envelope"],
  "lantern-festival": ["riddle-card", "sky-lantern", "river-lantern"],
  "dragon-boat": ["dragon-flag", "zongzi"],
  "mid-autumn": ["mooncake", "chrysanthemum", "sky-lantern"],
  "qingming": ["willow", "kite"],
  "qixi": ["needle-basket", "fruit"],
  "ghost-festival": ["river-lantern", "paper-boat"],
  "double-ninth": ["chrysanthemum", "dogwood"],
  "winter-solstice": ["dumpling", "reunion-table"],
};

const COLORS: Record<FestivalSignatureKind, string> = {
  "reunion-table": "#8a5a34",
  "door-god": "#b33b2f",
  "red-envelope": "#c13a2f",
  "riddle-card": "#e7c98f",
  "sky-lantern": "#ffb35f",
  "dragon-flag": "#2f6b5a",
  zongzi: "#6f8b4b",
  mooncake: "#c99a55",
  chrysanthemum: "#e3b23c",
  kite: "#7c5aa5",
  willow: "#7f9a57",
  "needle-basket": "#b88045",
  fruit: "#c65a3a",
  "river-lantern": "#f0b45d",
  "paper-boat": "#d7c7a2",
  dogwood: "#a84a32",
  dumpling: "#e7dcc5",
};

export function signatureColor(kind: FestivalSignatureKind): string {
  return COLORS[kind];
}

/**
 * The decoration planner owns lanterns; this companion adds one readable
 * festival object family per holiday, so ten festivals do not look identical.
 * Positions are deterministic and always inside the live event venue.
 */
export function planFestivalSignatures(input: {
  events: readonly { id: string; definitionId: string; category: CityEventCategory; status: string; venueId: string }[];
  venueCentre?: (venueId: string) => { x: number; z: number } | null;
  stalls?: readonly { eventId: string; x: number; z: number }[];
  /** Both banks of the landmark bridge; needed when a water venue has no road centre. */
  bankCentres?: readonly { x: number; z: number }[];
}): FestivalSignature[] {
  const out: FestivalSignature[] = [];
  const live = input.events.filter((event) => LIVE.has(event.status)).sort((a, b) => a.id.localeCompare(b.id));
  for (const event of live) {
    const festivalId = event.definitionId.startsWith("festival:") ? event.definitionId.slice("festival:".length) : "";
    const kinds = SIGNATURES[festivalId];
    if (!kinds) continue;
    const ownStalls = (input.stalls ?? []).filter((stall) => stall.eventId === event.id);
    const centre = input.venueCentre?.(event.venueId) ?? (ownStalls[0] ? { x: ownStalls[0].x, z: ownStalls[0].z } : null);
    // A water venue has no road centre: the dragon-boat flags belong on both banks.
    const centres = event.venueId.startsWith("water:") && input.bankCentres?.length
      ? input.bankCentres
      : centre ? [centre] : [];
    if (centres.length === 0) continue;
    for (let index = 0; index < kinds.length && out.length < SIGNATURE_LIMIT; index += 1) {
      const anchor = centres[index % centres.length];
      const angle = index * 2.15 + 0.6;
      const radius = 5.8 + index * 1.7;
      out.push({
        eventId: event.id,
        kind: kinds[index],
        x: anchor.x + Math.cos(angle) * radius,
        z: anchor.z + Math.sin(angle) * radius,
        rotation: angle,
      });
    }
  }
  return out;
}
export interface FestivalBankStall {
  eventId: string;
  side: "north" | "south";
  x: number;
  z: number;
  rotation: number;
}

export interface FestivalBankArea {
  bridgeCenter: { x: number; z: number };
  north: { roadId: string; point: { x: number; z: number } } | null;
  south: { roadId: string; point: { x: number; z: number } } | null;
}

/** Six modest stalls along each bank; the simulation owner of stalls is untouched. */
export function planFestivalBankStalls(input: {
  events: readonly { id: string; definitionId: string; category: CityEventCategory; status: string }[];
  area: FestivalBankArea | null;
}): FestivalBankStall[] {
  const area = input.area;
  if (!area) return [];
  const active = input.events.find((event) => event.definitionId.startsWith("festival:") && LIVE.has(event.status));
  if (!active) return [];
  const out: FestivalBankStall[] = [];
  for (const [side, bank] of [["north", area.north], ["south", area.south]] as const) {
    if (!bank) continue;
    const away = side === "north" ? 4.2 : -4.2;
    for (let index = 0; index < 6; index += 1) {
      const offset = (index - 2.5) * 4.2;
      out.push({ eventId: active.id, side, x: bank.point.x + offset, z: bank.point.z + away, rotation: 0 });
    }
  }
  return out;
}
