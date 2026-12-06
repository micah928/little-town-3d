import { describe, expect, it } from "vitest";
import {
  nearestBuildingGap,
  ROOF_TIMBER_LOD,
  roofTimberVisible,
} from "../../src/render/traditional-buildings/roof-geometry";

/** 一栋 9 × 8 × 8 m 的街屋：球心在 4 m 高、半径 0.5·hypot(9,8,8)。 */
function spheresOf(entries: Array<[number, number, number, number]>): Float32Array {
  const out = new Float32Array(entries.length * 4);
  entries.forEach(([x, y, z, radius], index) => {
    out[index * 4] = x;
    out[index * 4 + 1] = y;
    out[index * 4 + 2] = z;
    out[index * 4 + 3] = radius;
  });
  return out;
}

const HOUSE_SPHERE = spheresOf([[0, 4, 0, 0.5 * Math.hypot(9, 8, 8)]]);
/** view A 的机位高度：城市 360×300 的俯瞰把相机抬到约 97–104 m。 */
const OVERVIEW_HEIGHT = 104;
/** 展厅 / 贴地机位的高度：眼高 1.6–3 m。 */
const EYE_HEIGHT = 1.65;

describe("ROOF_TIMBER_LOD", () => {
  it("滞回带是有符号的：回来的距离一定比关掉的距离近", () => {
    expect(ROOF_TIMBER_LOD.showBelow).toBeLessThan(ROOF_TIMBER_LOD.hideAbove);
    expect(ROOF_TIMBER_LOD.checkInterval).toBeGreaterThan(0);
    expect(ROOF_TIMBER_LOD.birdEyeHeight).toBeGreaterThan(0);
  });
});

describe("roofTimberVisible", () => {
  it("高过标高之后：远过阈值就关掉椽檩，等于阈值还留着", () => {
    expect(roofTimberVisible(ROOF_TIMBER_LOD.hideAbove + 40, OVERVIEW_HEIGHT, true)).toBe(false);
    expect(roofTimberVisible(ROOF_TIMBER_LOD.hideAbove, OVERVIEW_HEIGHT, true)).toBe(true);
    expect(roofTimberVisible(ROOF_TIMBER_LOD.hideAbove + 0.01, OVERVIEW_HEIGHT, true)).toBe(false);
  });

  it("关掉之后不越过回来的距离就不重新打开", () => {
    const between = (ROOF_TIMBER_LOD.hideAbove + ROOF_TIMBER_LOD.showBelow) / 2;
    expect(roofTimberVisible(between, OVERVIEW_HEIGHT, false)).toBe(false);
    expect(roofTimberVisible(between, OVERVIEW_HEIGHT, true)).toBe(true);
  });

  it("近到回来的距离以内才重新打开，且是严格小于", () => {
    expect(roofTimberVisible(ROOF_TIMBER_LOD.showBelow, OVERVIEW_HEIGHT, false)).toBe(false);
    expect(roofTimberVisible(ROOF_TIMBER_LOD.showBelow - 0.01, OVERVIEW_HEIGHT, false)).toBe(true);
    expect(roofTimberVisible(0, OVERVIEW_HEIGHT, false)).toBe(true);
  });

  it("不到标高就一律画：贴地机位/展厅机位不管多远都不许退档", () => {
    expect(roofTimberVisible(1000, EYE_HEIGHT, true)).toBe(true);
    expect(roofTimberVisible(1000, EYE_HEIGHT, false)).toBe(true);
    expect(roofTimberVisible(1000, ROOF_TIMBER_LOD.birdEyeHeight - 0.01, true)).toBe(true);
    expect(roofTimberVisible(ROOF_TIMBER_LOD.hideAbove + 40, ROOF_TIMBER_LOD.birdEyeHeight, true)).toBe(false);
  });

  it("数不是有限值时按「画」处理：坏读数不偷近景的椽", () => {
    expect(roofTimberVisible(Number.NaN, OVERVIEW_HEIGHT, true)).toBe(true);
    expect(roofTimberVisible(Number.NaN, OVERVIEW_HEIGHT, false)).toBe(true);
    expect(roofTimberVisible(Number.POSITIVE_INFINITY, OVERVIEW_HEIGHT, false)).toBe(true);
    expect(roofTimberVisible(1000, Number.NaN, false)).toBe(true);
    expect(roofTimberVisible(1000, Number.POSITIVE_INFINITY, true)).toBe(true);
  });
});

describe("nearestBuildingGap", () => {
  it("没有建筑时给 +∞（于是远景档不会为不存在的屋顶付钱）", () => {
    expect(nearestBuildingGap(0, 100, 0, new Float32Array(0))).toBe(Number.POSITIVE_INFINITY);
  });

  it("量到的是外接球表面：街屋北侧 20 m 的相机给 20 − 半径", () => {
    const radius = 0.5 * Math.hypot(9, 8, 8);
    expect(nearestBuildingGap(0, 4, 0, HOUSE_SPHERE)).toBe(0);
    const gap = nearestBuildingGap(0, 4, 20 + radius, HOUSE_SPHERE);
    expect(gap).toBeGreaterThan(19.99);
    expect(gap).toBeLessThan(20.01);
  });

  it("相机在球里给 0，不会给负数", () => {
    expect(nearestBuildingGap(1, 4, 1, HOUSE_SPHERE)).toBe(0);
  });

  it("多栋取最近的那一栋，顺序无关", () => {
    const far = spheresOf([[0, 4, 0, 2], [0, 4, 30, 2]]);
    const near = spheresOf([[0, 4, 30, 2], [0, 4, 0, 2]]);
    expect(nearestBuildingGap(0, 4, 28, far)).toBeLessThan(0.01);
    expect(nearestBuildingGap(0, 4, 28, near)).toBeLessThan(0.01);
  });

  it("相机坐标坏了给 NaN，好让 roofTimberVisible 判成「画」", () => {
    expect(Number.isNaN(nearestBuildingGap(Number.NaN, 4, 0, HOUSE_SPHERE))).toBe(true);
    expect(
      roofTimberVisible(nearestBuildingGap(Number.NaN, 4, 0, HOUSE_SPHERE), OVERVIEW_HEIGHT, false)
    ).toBe(true);
  });

  it("3 m 近景一定在回来的距离以内，俯瞰全城一定在外面", () => {
    // 近景：相机离屋壳 3 m。
    const nearGap = nearestBuildingGap(0, 4, 0.5 * Math.hypot(9, 8, 8) + 3, HOUSE_SPHERE);
    expect(nearGap).toBeLessThan(ROOF_TIMBER_LOD.showBelow);
    expect(roofTimberVisible(nearGap, EYE_HEIGHT, true)).toBe(true);
    // 默认视角（view A）：城市 360×300、机位沿 (0.66,0.75) 拉到 169 m 外、抬到 97 m。
    const overview = spheresOf([[0, 4, 0, 0.5 * Math.hypot(40, 10, 40)]]);
    const overviewGap = nearestBuildingGap(111, 104, 127, overview);
    expect(overviewGap).toBeGreaterThan(ROOF_TIMBER_LOD.hideAbove);
    expect(roofTimberVisible(overviewGap, OVERVIEW_HEIGHT, true)).toBe(false);
  });

  it("展厅机位（眼高 1.65 m、离屋壳 14 m）与 view B/C 都留在近景档", () => {
    // 展厅：单栋楼在原点，相机 eye (−20.2, 1.65, 0)，外接球半径 0.5·hypot(8.7,3,7.5)，中心 y 1.5。
    const labSphere = spheresOf([[0, 1.5, 0, 0.5 * Math.hypot(8.7, 3, 7.5)]]);
    const labGap = nearestBuildingGap(-20.2, 1.65, 0, labSphere);
    // 14.3 m 已经比回来的距离（44 m）还近，单靠距离档就该照画；高度档是第二道保险。
    expect(labGap).toBeLessThan(ROOF_TIMBER_LOD.showBelow);
    expect(roofTimberVisible(labGap, 1.65, true)).toBe(true);
    // view B / C 的实测：离最近建筑 29.7 / 13.0 m，机位 18.1 / 6.8 m 高。
    expect(roofTimberVisible(29.74, 18.1, true)).toBe(true);
    expect(roofTimberVisible(13.02, 6.8, true)).toBe(true);
  });
});
