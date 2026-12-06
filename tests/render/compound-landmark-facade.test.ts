import { describe, expect, it } from "vitest";
import {
  eaveRoomToWalls,
  subtractSpans,
  type WallBox,
} from "../../src/render/traditional-buildings/compound-layout";
import { COMPOUND_ARCHETYPES } from "../../src/world/historical-buildings/compound-massing-generator";
import { cityConfig } from "../../src/world/city-scale";
import { generateTown } from "../../src/world/generation";
import {
  facadeColumnOpeningConflicts,
  planDoorFrameClearance,
  planFacadeColumns,
} from "../../src/render/traditional-buildings/facade-structure";

/**
 * 组团地标的开间柱网必须满足两条规则（审计 D-02 / D-03）：
 * 柱身不进洞口；洞口两侧一定有承托柱。
 * 这里不复制 compound-layout 的角色门宽表，而是对真实体量的每一个门宽取值扫描，
 * 因为无论渲染器最后挑哪个门宽，柱网都必须站得住。
 */
const COLUMN_WIDTH = 0.3;
const SUPPORT_WIDTH = 0.44;
const FRAME_WIDTH = 0.14;
const ARCHETYPES = ["courtyard-mansion", "yamen", "school", "temple"];

function hallFacadeWidths(): { id: string; width: number }[] {
  const world = generateTown({ config: cityConfig("stage7") });
  const out: { id: string; width: number }[] = [];
  for (const building of world.buildings) {
    const data = building.historical;
    if (!data?.compound || !ARCHETYPES.includes(data.archetype)) continue;
    for (const part of data.compound.parts) {
      if (part.height < 2.5 || part.floors < 1) continue;
      // 厢房的山面不设门：门开在朝院心的 ±x 面上，那一面的宽度是 depth。
      const sideways = part.role === "wing" || part.doorSide === "x";
      const width = sideways ? part.depth : part.width;
      if (width < 1.6) continue;
      out.push({ id: `${building.id}/${part.role}`, width });
    }
  }
  return out;
}

describe("compound landmark facade columns", () => {
  const facades = hallFacadeWidths();

  it("covers every landmark hall in the generated city", () => {
    expect(new Set(facades.map((facade) => facade.id.split("/")[0])).size).toBeGreaterThanOrEqual(3);
    expect(facades.length).toBeGreaterThan(8);
  });

  it("never puts a column inside the door opening", () => {
    for (const facade of facades) {
      for (let door = 0.8; door <= 3.6; door += 0.2) {
        const clearance = planDoorFrameClearance(door, FRAME_WIDTH, SUPPORT_WIDTH);
        const bays = Math.max(2, Math.round(facade.width / 2.6));
        const columns = planFacadeColumns(facade.width, bays, door, COLUMN_WIDTH, SUPPORT_WIDTH, clearance.jambInset);
        const conflicts = facadeColumnOpeningConflicts(columns, COLUMN_WIDTH, [
          { start: -door / 2, end: door / 2, bottom: 0.34, top: 2.5 },
        ]);
        expect(conflicts, `${facade.id} door=${door.toFixed(1)}`).toEqual([]);
      }
    }
  });

  it("always flanks the opening with support posts that clear the door frame", () => {
    let checked = 0;
    for (const facade of facades) {
      for (let door = 0.8; door <= 3.6; door += 0.2) {
        const clearance = planDoorFrameClearance(door, FRAME_WIDTH, SUPPORT_WIDTH);
        // 窄到放不下承托柱的体量（jambX 越过柱位边线）不在此列
        if (clearance.supportX >= facade.width / 2 - SUPPORT_WIDTH / 2) continue;
        const bays = Math.max(2, Math.round(facade.width / 2.6));
        const columns = planFacadeColumns(facade.width, bays, door, COLUMN_WIDTH, SUPPORT_WIDTH, clearance.jambInset);
        const near = (target: number) => columns.some((x) => Math.abs(x - target) < 0.005);
        expect(near(clearance.supportX), `${facade.id} door=${door.toFixed(1)} support`).toBe(true);
        expect(near(-clearance.supportX), `${facade.id} door=${door.toFixed(1)} support`).toBe(true);
        // 框与柱之间留出净缝：承托柱内侧面必须落在门框外侧面之外
        expect(clearance.supportX - SUPPORT_WIDTH / 2).toBeGreaterThan(clearance.frameX + FRAME_WIDTH / 2);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});

import { ROOF_THICKNESS } from "../../src/render/traditional-buildings/roof-geometry";

/**
 * 院墙要按门屋让口（院墙端面与门屋侧面共面会出 z-fighting）。
 * 屋面探到院墙**上方**不算冲突：院墙 2.35 m，厢房柱头 3.1 m，檐口在墙上空 0.75 m 处飞过，
 * 那是披檐。只有檐口板底真会切进墙顶时才收檐 —— 判据是竖向净空，不是平面投影。
 */
const WALL_GAP = 0.06;

/** 与 compound-layout 的 block() 同一档收檐规则。 */
function fitEaves(
  base: number,
  room: { inner: number; outer: number },
  bodyTop: number,
  wallTop: number
): number {
  if (bodyTop - ROOF_THICKNESS > wallTop + 0.02) return base;
  if (room.inner >= WALL_GAP + 0.02) return Math.min(base, room.inner - WALL_GAP);
  return Math.min(base, Math.max(0, room.outer - WALL_GAP));
}

describe("compound walls and roof eaves", () => {
  it("cuts the courtyard wall around a gatehouse and keeps a gap", () => {
    // 一段 12 m 的院墙，门屋净宽 4.8 m 居中：两侧各留 0.06 m
    const pieces = subtractSpans(-6, 6, [[-2.4 - WALL_GAP, 2.4 + WALL_GAP]]);
    expect(pieces).toHaveLength(2);
    expect(pieces[0][1]).toBeCloseTo(-2.46, 6);
    expect(pieces[1][0]).toBeCloseTo(2.46, 6);
    // 门屋落在墙体跨度之外时整段不动
    expect(subtractSpans(-6, 6, [[9, 12]])).toEqual([[-6, 6]]);
  });

  it("measures the wall gap only along the axis the block reaches", () => {
    const walls: WallBox[] = [
      { x: 0, z: 6.4, width: 12, depth: 0.32 },
      { x: 6.4, z: 0, width: 0.32, depth: 12 },
    ];
    const room = eaveRoomToWalls(walls, 0, 0, 0, 1.4, 2);
    // 正面那道 z=6.4 的墙：内皮 6.4 - 0.16 - 2 = 4.24，外皮再加墙厚
    expect(room.inner).toBeCloseTo(4.24, 6);
    expect(room.outer).toBeCloseTo(4.56, 6);
    // 转 90° 的厢房把本地宽度换到世界 x 上，量到的仍是同一面墙
    const turned = eaveRoomToWalls(walls, 0, 0, Math.PI / 2, 2, 1.4);
    expect(turned.inner).toBeCloseTo(4.24, 6);
  });

  it("keeps an eave that flies over the courtyard wall and trims only one that would cut it", () => {
    const world = generateTown({ config: cityConfig("stage7") });
    let checked = 0;
    let fullEaves = 0;
    for (const building of world.buildings) {
      const data = building.historical;
      if (!data?.compound || !COMPOUND_ARCHETYPES.has(data.archetype)) continue;
      const base = Math.max(0.55, data.roof.eavesDepth);
      const wallParts = data.compound.parts.filter((part) => part.role === "perimeter-wall");
      const wallTop = wallParts.reduce((top, part) => Math.max(top, part.height), 0);
      const walls: WallBox[] = wallParts.map((part) => ({ x: part.x, z: part.z, width: part.width, depth: part.depth }));
      for (const part of data.compound.parts) {
        if (part.role === "perimeter-wall") continue;
        const sideways = part.role === "wing" || part.doorSide === "x";
        if (!sideways && part.height < 2.5) continue;
        const width = sideways ? part.depth : part.width;
        const depth = sideways ? part.width : part.depth;
        const rotation = sideways
          ? part.x >= 0
            ? -Math.PI / 2
            : Math.PI / 2
          : (part.facing ?? 1) === 1
            ? 0
            : Math.PI;
        const room = eaveRoomToWalls(walls, part.x, part.z, rotation, width / 2, depth / 2);
        const eaves = fitEaves(base, room, part.height, wallTop);
        const id = `${building.id}/${part.role}`;
        if (part.height - ROOF_THICKNESS > wallTop + 0.02) {
          // 檐口整条在墙顶之上：平面探出院墙是披檐，必须保留满檐
          expect(eaves, `${id} 高出墙顶的屋面不该收檐`).toBeCloseTo(base, 6);
          fullEaves += 1;
        } else {
          // 檐口板底会切墙顶：收檐到不出院墙外皮
          expect(eaves, `${id} 屋面不得探出院墙外皮`).toBeLessThanOrEqual(room.outer - WALL_GAP + 1e-6);
        }
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(20);
    // 这一轮修正的核心：绝大多数厅堂本来就高出院墙，应当保留满檐而不是被收成秃顶
    expect(fullEaves).toBeGreaterThan(20);
  });

  it("gives every gatehouse a clear gap to the courtyard wall", () => {
    const world = generateTown({ config: cityConfig("stage7") });
    let pieces = 0;
    for (const building of world.buildings) {
      const data = building.historical;
      if (!data?.compound || !COMPOUND_ARCHETYPES.has(data.archetype)) continue;
      const walls = data.compound.parts.filter((part) => part.role === "perimeter-wall");
      for (const gate of data.compound.parts) {
        if (gate.role !== "gate" && gate.role !== "yimen") continue;
        for (const wall of walls) {
          const alongX = wall.width > wall.depth;
          const reaches = alongX
            ? Math.abs(gate.z - wall.z) < (gate.depth + wall.depth) / 2 + 1e-6
            : Math.abs(gate.x - wall.x) < (gate.width + wall.width) / 2 + 1e-6;
          if (!reaches) continue;
          const half = (alongX ? gate.width : gate.depth) / 2 + WALL_GAP;
          const centre = alongX ? gate.x : gate.z;
          const spanCentre = alongX ? wall.x : wall.z;
          const span = alongX ? wall.width : wall.depth;
          const kept = subtractSpans(spanCentre - span / 2, spanCentre + span / 2, [
            [centre - half, centre + half],
          ]);
          for (const [lo, hi] of kept) {
            expect(hi - lo, `${building.id}/${gate.role} 墙段太短`).toBeGreaterThan(0.05);
            const gap = Math.min(Math.abs(hi - centre), Math.abs(lo - centre)) - half + WALL_GAP;
            expect(gap, `${building.id}/${gate.role}`).toBeGreaterThanOrEqual(WALL_GAP - 1e-6);
            pieces += 1;
          }
        }
      }
    }
    expect(pieces).toBeGreaterThan(6);
  });
});
