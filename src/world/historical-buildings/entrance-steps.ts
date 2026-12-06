/**
 * 门前踏跺的唯一来源。渲染器照它落石阶，空间审计照它判定位置 ——
 * 两边各写一份就会漂：这就是 Stage 11 C 阶段之前 stair-placement 判不了的原因。
 *
 * 坐标是建筑本地系：+z 为正面，x 沿面阔居中。
 */

/** 店面敞口占面阔的比例。渲染器的门洞、门槛石与踏跺都用这一个数。 */
export const STOREFRONT_OPENING_RATIO = 0.7;

/** 实墙门洞净宽：面阔的 32%，最多 1.1 m。 */
export function solidDoorWidth(buildingWidth: number): number {
  return Math.min(1.1, buildingWidth * 0.32);
}

/** 店面敞口净宽。 */
export function storefrontOpeningWidth(buildingWidth: number): number {
  return buildingWidth * STOREFRONT_OPENING_RATIO;
}

/** 一级石阶：本地中心 x/z、面阔、厚度、进深（米）。底面一律落在 y = 0。 */
export interface EntranceStep {
  x: number;
  z: number;
  width: number;
  height: number;
  depth: number;
}

export interface EntranceStepInput {
  /** 面阔。 */
  width: number;
  /** 进深。 */
  depth: number;
  /** 敞口店面（true）还是实墙门（false）。 */
  open: boolean;
}

/**
 * 门前石阶：敞口店面两级、实墙门一级。数值与渲染器 Stage 10 的内联几何逐位相同，
 * 顺序由内向外（先近门、后落地）。
 */
export function planEntranceSteps(input: EntranceStepInput): EntranceStep[] {
  const half = input.depth / 2;
  if (input.open) {
    const opening = storefrontOpeningWidth(input.width);
    return [
      { x: 0, z: half + 0.32, width: opening * 0.86, height: 0.18, depth: 0.48 },
      { x: 0, z: half + 0.66, width: opening * 0.94, height: 0.12, depth: 0.42 },
    ];
  }
  const panel = solidDoorWidth(input.width);
  return [{ x: 0, z: half + 0.28, width: panel + 0.34, height: 0.1, depth: 0.44 }];
}
