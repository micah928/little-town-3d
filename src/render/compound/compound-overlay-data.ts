import type { Building, TownWorld } from "../../world/types";
import type { CompoundPartRole, CompoundType, CompoundCourtyardRole } from "../../world/types/compound-massing";
import type { FrontageKind } from "../../world/riverfront/frontage-types";
import { riverZAt } from "../../world/riverfront/frontage-generator";

/**
 * Pure geometry for the compound debug layer. Nothing here touches three: the
 * overlay component only turns these quads, markers and lines into instanced
 * draws, which keeps the layer testable and keeps business decisions in world.
 */
export interface OverlayQuad {
  x: number;
  z: number;
  width: number;
  depth: number;
  rotation: number;
  y: number;
  color: string;
}

export interface OverlayMarker {
  x: number;
  z: number;
  y: number;
  width: number;
  height: number;
  color: string;
}

export interface OverlayLine {
  x1: number;
  y1: number;
  z1: number;
  x2: number;
  y2: number;
  z2: number;
  color: string;
}

/** Which parts of the debug layer are switched on. */
export interface CompoundLayerFlags {
  bounds: boolean;
  courtyards: boolean;
  entrances: boolean;
  paths: boolean;
  frontage: boolean;
}

export interface CompoundOverlayData {
  quads: OverlayQuad[];
  markers: OverlayMarker[];
  lines: OverlayLine[];
}

export const COMPOUND_TYPE_COLORS: Record<CompoundType, string> = {
  mansion: "#d8b06a",
  yamen: "#6fa8d8",
  school: "#84b86f",
  temple: "#b98fd0",
  commercial: "#c0c0c0",
};

export const COURTYARD_COLORS: Record<CompoundCourtyardRole, string> = {
  front: "#8fbf9c",
  middle: "#7cb08e",
  rear: "#6aa17f",
  side: "#c9b073",
  garden: "#5f8f4f",
  pagoda: "#9a86c2",
  service: "#b39a7d",
  public: "#7aa8c2",
};

export const FRONTAGE_COLORS: Record<FrontageKind, string> = {
  commerce: "#e8a24a",
  "open-space": "#7fbf8f",
  "dock-passage": "#6fa8c8",
  "bridge-plaza": "#c8a8e8",
  gap: "#d86a6a",
};

const ENTRANCE_COLORS: Record<string, string> = {
  gate: "#f0c05a",
  "service-gate": "#9aa6b0",
  postern: "#9aa6b0",
  "hall-door": "#e8e0c8",
};

/** Fixed instance budgets: the layer is rebuilt from world data, never grown per frame. */
export const COMPOUND_QUAD_LIMIT = 256;
export const COMPOUND_MARKER_LIMIT = 128;
export const COMPOUND_LINE_LIMIT = 512;

/** Heights are stacked so a courtyard never z-fights the yard outline below it. */
const BOUNDS_Y = 0.1;
const COURTYARD_Y = 0.12;
const MARKER_Y = 0.14;
const PATH_Y = 0.16;
const FRONTAGE_Y = 0.18;
/** Thickness of the riverfront band drawn along the row. */
const FRONTAGE_BAND = 1.6;
/** Width of the four bars that frame a compound footprint. */
const OUTLINE_WIDTH = 0.35;
/** The band sits on the promenade, just off the water's edge of the row. */
const PROMENADE_OFFSET = 0.4;

/** Building local frame to world: the same rotation convention as the path planner. */
export function toWorld(building: Building, point: { x: number; z: number }): { x: number; z: number } {
  const cos = Math.cos(building.rotation);
  const sin = Math.sin(building.rotation);
  return {
    x: building.position.x + point.x * cos + point.z * sin,
    z: building.position.z - point.x * sin + point.z * cos,
  };
}

/** The compound every landmark carries, or null for ordinary street houses. */
function compoundOf(building: Building) {
  return building.historical?.compound ?? null;
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * One overlay frame for the whole town. The layer flags only decide what is
 * emitted, so switching a layer off costs nothing except a rebuild of this data.
 */
export function buildCompoundOverlay(world: TownWorld, flags: CompoundLayerFlags): CompoundOverlayData {
  const quads: OverlayQuad[] = [];
  const markers: OverlayMarker[] = [];
  const lines: OverlayLine[] = [];

  for (const building of world.buildings) {
    const compound = compoundOf(building);
    if (!compound) continue;

    if (flags.bounds) {
      // A frame, not a filled plate: a sheet would hide the courtyards drawn on
      // top of it and read as a painted roof over the whole lot.
      const color = COMPOUND_TYPE_COLORS[compound.type];
      const halfWidth = compound.yard.width / 2;
      const halfDepth = compound.yard.depth / 2;
      const bars: Array<{ x: number; z: number; width: number; depth: number }> = [
        { x: 0, z: halfDepth - OUTLINE_WIDTH / 2, width: compound.yard.width, depth: OUTLINE_WIDTH },
        { x: 0, z: -halfDepth + OUTLINE_WIDTH / 2, width: compound.yard.width, depth: OUTLINE_WIDTH },
        {
          x: halfWidth - OUTLINE_WIDTH / 2,
          z: 0,
          width: OUTLINE_WIDTH,
          depth: Math.max(0.05, compound.yard.depth - OUTLINE_WIDTH * 2),
        },
        {
          x: -halfWidth + OUTLINE_WIDTH / 2,
          z: 0,
          width: OUTLINE_WIDTH,
          depth: Math.max(0.05, compound.yard.depth - OUTLINE_WIDTH * 2),
        },
      ];
      for (const bar of bars) {
        const centre = toWorld(building, bar);
        quads.push({
          x: round(centre.x),
          z: round(centre.z),
          width: round(bar.width),
          depth: round(bar.depth),
          rotation: building.rotation,
          y: BOUNDS_Y,
          color,
        });
      }
    }

    if (flags.courtyards) {
      for (const courtyard of compound.courtyards) {
        const centre = toWorld(building, courtyard);
        quads.push({
          x: round(centre.x),
          z: round(centre.z),
          width: round(courtyard.width),
          depth: round(courtyard.depth),
          rotation: building.rotation,
          y: COURTYARD_Y,
          color: COURTYARD_COLORS[courtyard.role],
        });
      }
    }

    if (flags.entrances) {
      for (const entrance of compound.entrances) {
        const point = toWorld(building, entrance);
        markers.push({
          x: round(point.x),
          z: round(point.z),
          y: MARKER_Y,
          width: round(entrance.width),
          height: 0.5,
          color: ENTRANCE_COLORS[entrance.role] ?? "#cccccc",
        });
      }
    }

    if (flags.paths) {
      for (const path of compound.paths) {
        const color = path.kind === "spine" ? "#f2d89a" : "#b98f52";
        for (let index = 0; index + 1 < path.points.length; index += 1) {
          const a = toWorld(building, path.points[index]);
          const b = toWorld(building, path.points[index + 1]);
          lines.push({
            x1: round(a.x),
            y1: PATH_Y,
            z1: round(a.z),
            x2: round(b.x),
            y2: PATH_Y,
            z2: round(b.z),
            color,
          });
        }
      }
    }
  }

  if (flags.frontage && world.frontage && world.river) {
    const river = world.river;
    for (const segment of world.frontage.segments) {
      if (segment.z === undefined) continue;
      const midX = (segment.startX + segment.endX) / 2;
      const waterZ = riverZAt(river, midX);
      // The measured face is the water side of the row: draw the band on the
      // promenade so it stays visible instead of hiding inside the buildings.
      const towardsWater = segment.z < waterZ ? 1 : -1;
      const bandZ = waterZ - towardsWater * (river.width / 2 + PROMENADE_OFFSET + FRONTAGE_BAND / 2);
      quads.push({
        x: round(midX),
        z: round(bandZ),
        width: round(Math.max(0.05, segment.length - 0.12)),
        depth: FRONTAGE_BAND,
        rotation: 0,
        y: FRONTAGE_Y,
        color: FRONTAGE_COLORS[segment.kind],
      });
    }
  }

  return { quads, markers, lines };
}

/** Role counts for the panel: how many rooms of each kind a town has. */
export function countPartRoles(world: TownWorld): Record<CompoundPartRole, number> {
  const counts = new Map<CompoundPartRole, number>();
  for (const building of world.buildings) {
    const compound = compoundOf(building);
    if (!compound) continue;
    for (const part of compound.parts) counts.set(part.role, (counts.get(part.role) ?? 0) + 1);
  }
  const out = {} as Record<CompoundPartRole, number>;
  for (const [role, count] of counts) out[role] = count;
  return out;
}
