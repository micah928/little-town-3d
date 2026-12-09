export type StreetClass =
  | "market-main"
  | "riverside"
  | "connector"
  | "alley"
  | "bridge-approach";

export interface StreetClassRule {
  label: string;
  /** Carriageway width in metres (game scale). */
  width: number;
  sidewalk: number;
  /** Half-extent of the walkable frontage strip along the street. */
  frontageDepth: number;
  shopsDensity: number;
  treeDensity: number;
  stallDensity: number;
}

export const NORTHERN_SONG_STREETS: Record<StreetClass, StreetClassRule> = {
  "market-main": { label: "商业主街", width: 10, sidewalk: 2.2, frontageDepth: 9, shopsDensity: 0.9, treeDensity: 0.25, stallDensity: 0.7 },
  riverside: { label: "沿河街", width: 4.8, sidewalk: 0.6, frontageDepth: 8, shopsDensity: 0.8, treeDensity: 0.5, stallDensity: 0.5 },
  connector: { label: "次级街巷", width: 6, sidewalk: 1.4, frontageDepth: 7, shopsDensity: 0.5, treeDensity: 0.4, stallDensity: 0.25 },
  alley: { label: "生活巷道", width: 4, sidewalk: 0.9, frontageDepth: 6, shopsDensity: 0.2, treeDensity: 0.45, stallDensity: 0.1 },
  "bridge-approach": { label: "桥头大街", width: 11, sidewalk: 2.4, frontageDepth: 11, shopsDensity: 1, treeDensity: 0.15, stallDensity: 0.95 },
};

/* ---------------------------------------------------------------------------
 * 出檐比值（任务书 6.1「屋檐长度比例统一」）
 *
 * 出檐不能由样式区间一拍脑袋决定：审计口径（src/world/spatial-audit.ts 的
 * eaveOverhang）与渲染口径（TraditionalBuildingRenderer 的 eaves）是同一个算式
 *
 *     挑出 = eavesDepth × 坡度系数 + 博风挑出常量
 *
 * 所以「街宽 → 允许挑出 → 反推 eavesDepth」必须是纯函数，落位时就写进建筑数据，
 * 渲染与审计都只读这一个数。比值上限按单侧挑出 / 街全宽计。
 * ------------------------------------------------------------------------- */

/** 单侧挑出 / 街全宽 的上限。 */
export const EAVE_RATIO_CAP = 0.2;
/** 绝对挑出下限（米）：窄巷不许把檐收没。 */
export const EAVE_OVERHANG_FLOOR = 1.0;
/** 悬山（overhang）把挑檐沿山面再放大一档。 */
export const EAVE_SLOPE_FACTOR = 1.15;
/** 悬山的博风挑出常量（米）。 */
export const EAVE_GABLE_OVER = 0.5;

/** 街全宽 = 车行道 + 两侧人行道。 */
export function streetFullWidth(streetClass: StreetClass): number {
  const rule = NORTHERN_SONG_STREETS[streetClass];
  return rule.width + rule.sidewalk * 2;
}

/** 街类拿不到时用的兜底街宽：五类街全宽的中位数。 */
export const MEDIAN_STREET_FULL_WIDTH: number = medianStreetWidth();

function medianStreetWidth(): number {
  const widths = (Object.keys(NORTHERN_SONG_STREETS) as StreetClass[])
    .map(streetFullWidth)
    .sort((a, b) => a - b);
  const mid = Math.floor(widths.length / 2);
  return widths.length % 2 === 0 ? (widths[mid - 1]! + widths[mid]!) / 2 : widths[mid]!;
}

/** 屋顶几何的坡度系数：悬山 1.15，其余 1（与渲染器同一算式）。 */
export function eaveSlopeFactor(form: string): number {
  return form === "overhang" ? EAVE_SLOPE_FACTOR : 1;
}

/** 由 eavesDepth 得挑出（审计与渲染共用的正算）。 */
export function eaveOverhangOf(eavesDepth: number, form: string): number {
  return eavesDepth * eaveSlopeFactor(form) + EAVE_GABLE_OVER;
}

/** 给定街全宽允许的最大挑出。 */
export function eaveOverhangLimitForWidth(fullWidth: number): number {
  return Math.max(EAVE_OVERHANG_FLOOR, fullWidth * EAVE_RATIO_CAP);
}

/** 给定街类允许的最大挑出。 */
export function eaveOverhangLimit(streetClass: StreetClass): number {
  return eaveOverhangLimitForWidth(streetFullWidth(streetClass));
}

/**
 * 落位时写进建筑的 eavesDepth：样式抽样值按街宽封顶，且不低于绝对挑出下限。
 * 街类缺失时按全局中位街宽，于是与「拿不到就用中位街宽」的约定一致。
 */
export function cappedEavesDepth(
  streetClass: StreetClass | undefined,
  styleEavesDepth: number,
  form: string
): number {
  const limit =
    streetClass === undefined ? eaveOverhangLimitForWidth(MEDIAN_STREET_FULL_WIDTH) : eaveOverhangLimit(streetClass);
  const styleOverhang = eaveOverhangOf(styleEavesDepth, form);
  const target = Math.max(EAVE_OVERHANG_FLOOR, Math.min(styleOverhang, limit));
  return (target - EAVE_GABLE_OVER) / eaveSlopeFactor(form);
}

/** Layout of the historical town, in town-local metres from the centre. */
export interface HistoricalLayout {
  /** North–south streets (fixed x). */
  verticals: Array<{ coordinate: number; streetClass: StreetClass; jitter: number }>;
  /** East–west streets (fixed z), excluding the two riverside streets. */
  horizontals: Array<{ coordinate: number; streetClass: StreetClass; jitter: number }>;
  /** Distance of each riverside street centre-line from the river edge. */
  northRiversideOffset: number;
  southRiversideOffset: number;
  /** Radius around the bridge ends that counts as bridgehead market. */
  bridgeheadRadius: number;
  /** Radius around the town centre that counts as dense commercial core. */
  coreRadius: number;
}

export const BIANJING_LAYOUT: HistoricalLayout = {
  verticals: [
    { coordinate: -86, streetClass: "connector", jitter: 1.2 },
    // 桥头大街跟着桥走：虹桥现在落在这条街上（见 bianjing-generator 的桥位表）。
    { coordinate: -48, streetClass: "alley", jitter: 1.6 },
    { coordinate: -12, streetClass: "bridge-approach", jitter: 0 },
    { coordinate: 26, streetClass: "market-main", jitter: 0.8 },
    { coordinate: 62, streetClass: "alley", jitter: 1.8 },
    { coordinate: 94, streetClass: "connector", jitter: 1.0 },
  ],
  horizontals: [
    { coordinate: -86, streetClass: "connector", jitter: 1.2 },
    { coordinate: -62, streetClass: "connector", jitter: 1.4 },
    { coordinate: -36, streetClass: "market-main", jitter: 0.8 },
    { coordinate: 44, streetClass: "alley", jitter: 1.5 },
    { coordinate: 70, streetClass: "connector", jitter: 1.4 },
    { coordinate: 90, streetClass: "alley", jitter: 1.5 },
  ],
  /** Extra gap between the river bank edge and the riverside street centre-line. */
  northRiversideOffset: 0,
  southRiversideOffset: 0,
  bridgeheadRadius: 26,
  coreRadius: 42,
};
