import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  ROOF_THICKNESS,
  ROOF_TIMBER,
  planRoofBargeBoards,
  planRoofPurlins,
  planRoofRafters,
  planRoofTimber,
  roofMemberMatrix,
  roofMetrics,
  roofTopAt,
  type RoofSpec,
  type RoofTimberMember,
} from "../../src/render/traditional-buildings/roof-geometry";

const HOUSE: RoofSpec = { width: 8.7, depth: 7.5, rise: 2, eaves: 1.1, form: "gable" };
const OVERHANG: RoofSpec = { ...HOUSE, form: "overhang", gableOver: 0.55 };
const HALL: RoofSpec = { width: 29.1, depth: 12.9, rise: 2.9, eaves: 1.2, form: "hip" };
const LEAN_TO: RoofSpec = { width: 9.85, depth: 7.88, rise: 2, eaves: 1.2, form: "lean-to" };
const ALL: RoofSpec[] = [HOUSE, OVERHANG, HALL, LEAN_TO];

/** 屋面板底；构件必须挂在它下面。 */
const slabAt = (spec: RoofSpec, x: number, z: number): number => roofTopAt(spec, x, z) - ROOF_THICKNESS;

/** 一根构件盒体的八个角（屋顶基准面按 0 计）。 */
function cornersOf(member: RoofTimberMember): THREE.Vector3[] {
  const matrix = roofMemberMatrix(member, 0);
  const corners: THREE.Vector3[] = [];
  for (const sx of [-0.5, 0.5]) {
    for (const sy of [-0.5, 0.5]) {
      for (const sz of [-0.5, 0.5]) {
        corners.push(new THREE.Vector3(sx, sy, sz).applyMatrix4(matrix));
      }
    }
  }
  return corners;
}

const cos = (member: RoofTimberMember): number => Math.cos(member.pitchX) * Math.cos(member.pitchZ);

describe("planRoofRafters", () => {
  it("人字坡：两端各一坡，从脊下排到檐口内侧", () => {
    const { halfDepth } = roofMetrics(HOUSE);
    const front = planRoofRafters(HOUSE).filter((member) => member.z > 0);
    expect(front.length).toBeGreaterThan(8);
    const zs = front.flatMap((member) => cornersOf(member).map((point) => point.z));
    // 檐口端收进檐口条 0.16 m 之内，脊端不越过屋脊。
    expect(Math.max(...zs)).toBeLessThanOrEqual(halfDepth - 0.1);
    expect(Math.max(...zs)).toBeGreaterThanOrEqual(halfDepth - 0.3);
    expect(Math.min(...zs)).toBeGreaterThanOrEqual(-0.07);
    expect(Math.min(...zs)).toBeLessThanOrEqual(0.07);
  });

  it("椽距不超过 0.6 m，两端与出檐边等距", () => {
    const { halfWidth } = roofMetrics(HOUSE);
    const xs = [...new Set(planRoofRafters(HOUSE).filter((member) => member.z > 0).map((member) => member.x))];
    xs.sort((a, b) => a - b);
    expect(xs.length).toBeGreaterThanOrEqual(2);
    for (let index = 1; index < xs.length; index += 1) {
      expect(xs[index] - xs[index - 1]).toBeLessThanOrEqual(ROOF_TIMBER.rafter.spacing + 1e-6);
    }
    expect(xs[0]).toBeCloseTo(-(halfWidth - 0.1), 3);
    expect(xs[xs.length - 1]).toBeCloseTo(halfWidth - 0.1, 3);
  });

  it("歇山四坡都有椽，翼角处按侧坡收短", () => {
    const { halfDepth } = roofMetrics(HALL);
    const members = planRoofRafters(HALL);
    expect(members.some((member) => member.pitchX > 0.05 && member.z > 0)).toBe(true);
    expect(members.some((member) => member.pitchX < -0.05 && member.z < 0)).toBe(true);
    expect(members.some((member) => member.pitchZ > 0.05)).toBe(true);
    expect(members.some((member) => member.pitchZ < -0.05)).toBe(true);
    // 正面坡最短的一根是翼角那根，明显短于中部。
    const main = members.filter((member) => Math.abs(member.pitchZ) < 1e-9 && member.z > 0);
    const shortest = Math.min(...main.map((member) => member.length));
    const longest = Math.max(...main.map((member) => member.length));
    expect(shortest).toBeLessThan(longest);
    expect(longest).toBeLessThanOrEqual(Math.hypot(halfDepth, HALL.rise));
  });

  it("单坡只有一坡椽，从后墙排到前檐", () => {
    const members = planRoofRafters(LEAN_TO);
    expect(members.length).toBeGreaterThan(8);
    expect(members.every((member) => member.pitchX > 0)).toBe(true);
    const zs = members.flatMap((member) => cornersOf(member).map((point) => point.z));
    expect(Math.min(...zs)).toBeGreaterThan(-LEAN_TO.depth / 2);
    expect(Math.max(...zs)).toBeLessThan(LEAN_TO.depth / 2 + LEAN_TO.eaves);
  });
});

describe("planRoofPurlins", () => {
  it("毎坡 2–3 道檩，硬山收在山墙内", () => {
    const members = planRoofPurlins(HOUSE);
    expect(members.length).toBe(ROOF_TIMBER.purlin.lines.length * 2);
    for (const member of members) {
      expect(Math.abs(member.x)).toBeLessThan(1e-9);
      expect(member.width).toBeLessThan(HOUSE.width);
      expect(Math.abs(member.z) + member.length / 2).toBeLessThanOrEqual(HOUSE.depth / 2);
      expect(Math.abs(member.pitchX)).toBeLessThan(1e-9);
    }
    // 三条道的高度沿坡度递减。
    const front = members.filter((member) => member.z > 0).sort((a, b) => a.z - b.z);
    expect(front[0].y).toBeGreaterThan(front[front.length - 1].y);
  });

  it("悬山檩挑到出檐，歇山檩在两坡交界内收头，单坡三道", () => {
    const { halfWidth } = roofMetrics(OVERHANG);
    for (const member of planRoofPurlins(OVERHANG)) {
      expect(member.width).toBeCloseTo(halfWidth * 2 - 0.1, 6);
    }
    const hip = planRoofPurlins(HALL);
    const hipHalf = roofMetrics(HALL).halfWidth;
    for (const member of hip) {
      expect(member.width / 2).toBeLessThan(hipHalf);
    }
    expect(new Set(hip.map((member) => member.width)).size).toBeGreaterThan(1);
    expect(planRoofPurlins(LEAN_TO).length).toBe(ROOF_TIMBER.purlin.lines.length);
  });

  it("檩压在椽下，不与椽同高", () => {
    const rafters = planRoofRafters(HOUSE);
    const reference = rafters.find((rafter) => Math.abs(rafter.pitchZ) < 1e-9)!;
    // 椽是一整条斜梁，把它的顶面沿坡延到檩所在的 z 再比高。
    const rafterTopAt = (z: number): number =>
      reference.y +
      (reference.height / 2) * Math.cos(reference.pitchX) -
      Math.tan(reference.pitchX) * (z - reference.z);
    for (const purlin of planRoofPurlins(HOUSE)) {
      const top = purlin.y + purlin.height / 2;
      expect(top).toBeLessThan(rafterTopAt(purlin.z) - 0.01);
      expect(top).toBeLessThan(rafterTopAt(-purlin.z) - 0.01);
    }
  });
});

describe("planRoofBargeBoards", () => {
  it("悬山与硬山各两条，歇山与单坡没有", () => {
    expect(planRoofBargeBoards(HOUSE).length).toBe(4);
    expect(planRoofBargeBoards(OVERHANG).length).toBe(4);
    expect(planRoofBargeBoards(HALL).length).toBe(0);
    expect(planRoofBargeBoards(LEAN_TO).length).toBe(0);
  });

  it("贴在山墙外侧，倾角与坡面一致，顶边压在屋面外沿之下", () => {
    const { halfWidth, halfDepth } = roofMetrics(HOUSE);
    const angle = Math.atan2(HOUSE.rise, halfDepth);
    for (const board of planRoofBargeBoards(HOUSE)) {
      expect(Math.abs(board.x)).toBeGreaterThan(halfWidth);
      expect(Math.abs(board.x)).toBeLessThan(halfWidth + 0.12);
      expect(Math.abs(board.pitchX)).toBeCloseTo(angle, 6);
      expect(board.height).toBeCloseTo(ROOF_TIMBER.barge.height, 6);
      expect(board.length).toBeGreaterThan(halfDepth * 0.7);
      for (const point of cornersOf(board)) {
        expect(point.y).toBeLessThanOrEqual(roofTopAt(HOUSE, point.x, point.z) - 0.004);
      }
    }
  });
});

describe("共同约束", () => {
  it("椽与檩都挂在屋面板底之下，博风板只挂在屋面外沿之下", () => {
    for (const spec of ALL) {
      for (const member of [...planRoofRafters(spec), ...planRoofPurlins(spec)]) {
        const topOfMember = member.y + (member.height / 2) * cos(member);
        expect(topOfMember).toBeLessThanOrEqual(slabAt(spec, member.x, member.z) - 0.008);
      }
    }
  });

  it("没有任何构件件顶穿屋面顶面", () => {
    for (const spec of ALL) {
      for (const member of planRoofTimber(spec)) {
        for (const point of cornersOf(member)) {
          expect(point.y).toBeLessThanOrEqual(roofTopAt(spec, point.x, point.z) - 0.004);
        }
      }
    }
  });

  it("数值全部有限、口径确定，家具尺寸照尺寸表", () => {
    for (const spec of ALL) {
      const first = planRoofTimber(spec);
      const second = planRoofTimber(spec);
      expect(second).toEqual(first);
      for (const member of first) {
        for (const value of [member.x, member.y, member.z, member.width, member.height, member.length, member.pitchX, member.pitchZ]) {
          expect(Number.isFinite(value)).toBe(true);
        }
        expect(member.width).toBeGreaterThan(0);
        expect(member.height).toBeGreaterThan(0);
        expect(member.length).toBeGreaterThan(0);
      }
    }
    for (const rafter of planRoofRafters(HOUSE)) {
      expect(rafter.width).toBeCloseTo(ROOF_TIMBER.rafter.width, 6);
      expect(rafter.height).toBeCloseTo(ROOF_TIMBER.rafter.height, 6);
    }
  });

  it("椽位列数够密：单栋人字坡至少 30 根", () => {
    expect(planRoofRafters(HOUSE).length).toBeGreaterThanOrEqual(30);
    expect(planRoofTimber(HOUSE).length).toBe(planRoofRafters(HOUSE).length + 6 + 4);
  });
});
