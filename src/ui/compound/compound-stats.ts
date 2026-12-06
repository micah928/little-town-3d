import type { TownWorld } from "../../world/types";
import type { CompoundPartRole, CompoundType } from "../../world/types/compound-massing";
import { countPartRoles } from "../../render/compound/compound-overlay-data";

/** One row of the building-type tally. */
export interface CompoundTypeRow {
  type: CompoundType;
  count: number;
  footprintArea: number;
  lotArea: number;
}

/** River frontage figures as the panel shows them: metres and ratios, already rounded. */
export interface FrontageStatRow {
  availableLength: number;
  occupiedLength: number;
  activeCommercialLength: number;
  openSpaceLength: number;
  gapLength: number;
  gapCount: number;
  continuityRatio: number;
  activeCommercialRatio: number;
}

export interface CompoundStats {
  compounds: number;
  /** Square metres of lot the compounds sit on. */
  lotArea: number;
  footprintArea: number;
  courtyardArea: number;
  /** Built area over lot area — the coverage the brief asks to report. */
  coverageRatio: number;
  /** Courtyard area over lot area: what is left open inside the walls. */
  openSpaceRatio: number;
  types: CompoundTypeRow[];
  rooms: Array<{ role: CompoundPartRole; count: number }>;
  entrances: number;
  /** Centre-line length of the courtyard paths, in metres. */
  pathLength: number;
  frontage: FrontageStatRow | null;
}

const round = (value: number): number => Math.round(value * 1000) / 1000;

/**
 * Everything the compound panel reports, read straight off the world. Ratios are
 * area-weighted (total footprint over total lot), not an average of averages, so
 * one large yamen cannot be outvoted by three small mansions.
 */
export function computeCompoundStats(world: TownWorld): CompoundStats {
  const byType = new Map<CompoundType, CompoundTypeRow>();
  const pathSegments: number[] = [];
  let compounds = 0;
  let lotArea = 0;
  let footprintArea = 0;
  let courtyardArea = 0;
  let entrances = 0;

  for (const building of world.buildings) {
    const compound = building.historical?.compound;
    if (!compound) continue;
    compounds += 1;
    lotArea += compound.metadata.lotArea;
    footprintArea += compound.metadata.footprintArea;
    courtyardArea += compound.metadata.courtyardArea;
    entrances += compound.entrances.length;
    for (const path of compound.paths) {
      for (let index = 0; index + 1 < path.points.length; index += 1) {
        const a = path.points[index];
        const b = path.points[index + 1];
        pathSegments.push(Math.hypot(b.x - a.x, b.z - a.z));
      }
    }
    const row = byType.get(compound.type) ?? {
      type: compound.type,
      count: 0,
      footprintArea: 0,
      lotArea: 0,
    };
    row.count += 1;
    row.footprintArea += compound.metadata.footprintArea;
    row.lotArea += compound.metadata.lotArea;
    byType.set(compound.type, row);
  }

  const roles = countPartRoles(world);
  const rooms = (Object.entries(roles) as Array<[CompoundPartRole, number]>)
    .map(([role, count]) => ({ role, count }))
    .sort((a, b) => b.count - a.count || a.role.localeCompare(b.role));

  const plan = world.frontage;
  return {
    compounds,
    lotArea: round(lotArea),
    footprintArea: round(footprintArea),
    courtyardArea: round(courtyardArea),
    coverageRatio: lotArea > 0 ? round(footprintArea / lotArea) : 0,
    openSpaceRatio: lotArea > 0 ? round(courtyardArea / lotArea) : 0,
    types: [...byType.values()]
      .map((row) => ({ ...row, footprintArea: round(row.footprintArea), lotArea: round(row.lotArea) }))
      .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type)),
    rooms,
    entrances,
    pathLength: round(pathSegments.reduce((sum, length) => sum + length, 0)),
    frontage: plan
      ? {
          availableLength: plan.availableLength,
          occupiedLength: plan.occupiedLength,
          activeCommercialLength: plan.activeCommercialLength,
          openSpaceLength: plan.openSpaceLength,
          gapLength: plan.gapLength,
          gapCount: plan.gapCount,
          continuityRatio: plan.continuityRatio,
          activeCommercialRatio: plan.activeCommercialRatio,
        }
      : null,
  };
}

const TYPE_LABELS: Record<CompoundType, string> = {
  mansion: "宅邸",
  yamen: "官署",
  school: "学堂",
  temple: "寺庙",
  commercial: "楼店",
};

const ROLE_LABELS: Partial<Record<CompoundPartRole, string>> = {
  "main-hall": "正厅",
  yimen: "仪门",
  wing: "厢房",
  "servant-room": "仆役房",
  kitchen: "厨房",
  storehouse: "仓房",
  stable: "车马区",
  "stable-yard": "车马院",
  "garden-plot": "花圃",
  study: "书斋",
  "lecture-hall": "讲堂",
  classroom: "学舍",
  library: "藏书阁",
  "sutra-hall": "藏经阁",
  "monk-cell": "僧舍",
  office: "吏房",
  "waiting-hall": "候厅",
  gate: "门屋",
  court: "庭院",
  "perimeter-wall": "院墙",
  "screen-wall": "影壁",
};

export function compoundTypeLabel(type: CompoundType): string {
  return TYPE_LABELS[type];
}

export function compoundRoleLabel(role: CompoundPartRole): string {
  return ROLE_LABELS[role] ?? role;
}
