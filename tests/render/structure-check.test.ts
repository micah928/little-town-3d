import { describe, expect, it } from "vitest";
import { TIMBER_SYSTEM } from "../../src/data/styles/northern-song/architecture-config";
import {
  eaveLineLevels,
  planDoorFrameClearance,
  planFacadeColumns,
  planFacadeWindowsBetweenColumns,
  planGablePosts,
  planStoreys,
  wallSegmentsAroundOpenings,
} from "../../src/render/traditional-buildings/facade-structure";
import {
  ROOF_THICKNESS,
  roofMetrics,
  roofUndersideAt,
  type RoofSpec,
} from "../../src/render/traditional-buildings/roof-geometry";
import {
  checkCompoundBlock,
  checkStreetBuilding,
  type BlockStructureInput,
  type StructureBand,
  type StructureBeam,
  type StructureColumn,
  type StructureEaveStrip,
  type StructureFace,
  type StructureOpening,
  type StructureSnapshot,
  type StructureWallSegment,
  type StreetStructureInput,
  type Violation,
} from "../../src/render/traditional-buildings/structure-check";

// 夹具照抄渲染器的算式：柱位、洞口、墙段、梁枋、楼层全部来自同一族纯函数，
// 反例只扭一个数，因此每条规则失败时都能指到具体那根杆件。
const W = 6;
const D = 6;
const EAVES = 1;
const RISE = 1.8;
const COLUMN = 0.3;
const SUPPORT = 0.44;
const LINTEL = 0.34;
const DOOR_WIDTH = Math.min(1.1, W * 0.32);
const STREET_PLINTH = 0.32;
const BLOCK_PLINTH = 0.34;

interface FixtureOptions {
  bodyTop?: number;
  floors?: number;
  plinthTop?: number;
  compound?: boolean;
}

function snapshot(options: FixtureOptions = {}): StructureSnapshot {
  const bodyTop = options.bodyTop ?? 3.2;
  const floors = options.floors ?? 1;
  const plinthTop = options.plinthTop ?? STREET_PLINTH;
  const compound = options.compound === true;
  const spec: RoofSpec = { width: W, depth: D, rise: RISE, eaves: EAVES, form: "gable" };
  const undersideAt = (x: number, z: number): number => bodyTop + roofUndersideAt(spec, x, z);
  const headAt = (z: number): number => Math.min(undersideAt(0, z), undersideAt(W / 2, z));
  const eavePostTop = headAt(D / 2 - 0.05) - LINTEL;
  const rearHead = headAt(-D / 2);
  const eaveLevels = eaveLineLevels(bodyTop, ROOF_THICKNESS);
  const metrics = roofMetrics(spec);
  const storeys = planStoreys(plinthTop, eavePostTop, floors, TIMBER_SYSTEM.floorHeight);
  const groundBandTop = storeys[1] - 0.02;
  const bays = Math.max(2, Math.round(W / 2.2));
  const clearance = planDoorFrameClearance(DOOR_WIDTH, 0.14, SUPPORT);
  const frontColumns = planFacadeColumns(W, bays, DOOR_WIDTH, COLUMN, SUPPORT, clearance.jambInset);
  const rearPane = Math.min(1.5, W * 0.3);
  const rearColumns = [-W / 2, -rearPane / 2 - 0.12, rearPane / 2 + 0.12, W / 2];
  const windowY = Math.min(bodyTop - 0.9, 1.6);
  const gablePosts = planGablePosts(D, 2.2);
  const door: StructureOpening = {
    kind: "door",
    start: -DOOR_WIDTH / 2,
    end: DOOR_WIDTH / 2,
    bottom: plinthTop,
    top: plinthTop + 2.1,
  };
  const rearOpening: StructureOpening = {
    kind: "window",
    start: -rearPane / 2,
    end: rearPane / 2,
    bottom: windowY - 0.5,
    top: windowY + 0.5,
  };

  const frontBeams: StructureBeam[] = [
    { y: eavePostTop + LINTEL / 2, height: LINTEL, start: -(W + 0.2) / 2, end: (W + 0.2) / 2 },
  ];
  const rearBeams: StructureBeam[] = compound
    ? [{ y: rearHead - LINTEL / 2, height: LINTEL, start: -(W + 0.2) / 2, end: (W + 0.2) / 2 }]
    : [{ y: rearHead - 0.1, height: 0.2, start: -(W + 0.06) / 2, end: (W + 0.06) / 2 }];
  const sideBeams: StructureBeam[] = [
    compound
      ? { y: eavePostTop + LINTEL / 2, height: LINTEL, start: -(D + 0.5) / 2, end: (D + 0.5) / 2 }
      : { y: Math.min(bodyTop - 0.3, 2.75), height: 0.2, start: -(D + 0.06) / 2, end: (D + 0.06) / 2 },
  ];

  const frontColumnsAll: StructureColumn[] = frontColumns.map((x) => ({
    x,
    foot: plinthTop,
    head: compound && storeys.length > 2 ? storeys[1] - 0.28 : eavePostTop,
    width: COLUMN,
    plinth: { foot: plinthTop, top: plinthTop + 0.22 },
    normal: [0.02 - COLUMN / 2, 0.02 + COLUMN / 2],
  }));
  const rearColumnsAll: StructureColumn[] = compound
    ? []
    : rearColumns.map((x) => ({
        x,
        foot: plinthTop,
        head: rearHead - 0.2,
        width: 0.22,
        normal: [-0.13, 0.05],
      }));
  const sideColumnsAll: StructureColumn[] = gablePosts.map((z) => ({
    x: z,
    foot: plinthTop,
    head: compound ? bodyTop : headAt(z) - 0.02,
    width: compound ? 0.22 : 0.24,
    headroom: headAt(z),
    normal: compound ? [-0.09, 0.09] : [-0.04, 0.12],
  }));

  const frontWalls: StructureWallSegment[] = wallSegmentsAroundOpenings(W, plinthTop, groundBandTop, [door]);
  const rearWalls: StructureWallSegment[] = compound
    ? [{ center: 0, length: W, bottom: plinthTop, height: groundBandTop - plinthTop }]
    : wallSegmentsAroundOpenings(W, plinthTop, Math.min(rearHead, groundBandTop), [rearOpening]);
  const sideWalls: StructureWallSegment[] = compound
    ? [{ center: 0, length: D, bottom: plinthTop, height: bodyTop - plinthTop }]
    : wallSegmentsAroundOpenings(D, plinthTop, bodyTop, []);

  const bands: StructureBand[] = [];
  for (let level = 1; level < storeys.length - 1; level += 1) {
    const bandBottom = storeys[level];
    const bandTop = storeys[level + 1] - 0.02;
    frontBeams.push({ y: bandBottom - 0.14, height: 0.28, start: -(W + 0.2) / 2, end: (W + 0.2) / 2 });
    rearBeams.push({ y: bandBottom - 0.14, height: 0.28, start: -(W + 0.2) / 2, end: (W + 0.2) / 2 });
    sideBeams.push({ y: bandBottom - 0.14, height: 0.28, start: -D / 2, end: D / 2 });
    const band: StructureBand = {
      bottom: bandBottom,
      top: bandTop,
      front: { columns: [], openings: [], walls: [] },
      rear: { columns: [], openings: [], walls: [] },
    };
    if (compound) {
      // 与 compound-layout.ts 的 postTop 同步：只有中间层让出楼板梁，顶层直接顶到额枋底。
      const postTop = level + 1 < storeys.length - 1 ? storeys[level + 1] - 0.28 : eavePostTop;
      for (const x of frontColumns) {
        band.front.columns.push({
          x,
          foot: bandBottom,
          head: postTop,
          width: COLUMN,
          normal: [0.02 - COLUMN / 2, 0.02 + COLUMN / 2],
        });
      }
    }
    if (bandTop - bandBottom >= 1.6) {
      const winBottom = bandBottom + 0.95;
      const winTop = Math.min(winBottom + 1.04, bandTop - 0.12);
      if (winTop - winBottom > 0.6) {
        const width = (W / bays) * 0.62;
        band.front.openings = planFacadeWindowsBetweenColumns(frontColumns, width).map((window) => ({
          kind: "window",
          start: window.center - window.width / 2,
          end: window.center + window.width / 2,
          bottom: winBottom,
          top: winTop,
        }));
        band.front.walls = wallSegmentsAroundOpenings(W, bandBottom, bandTop, band.front.openings);
        const rearTop = Math.min(bandTop, rearHead);
        if (rearTop - bandBottom > 0.4) {
          band.rear.openings = planFacadeWindowsBetweenColumns(rearColumns, width).map((window) => ({
            kind: "window",
            start: window.center - window.width / 2,
            end: window.center + window.width / 2,
            bottom: winBottom,
            top: Math.min(winTop, rearTop),
          }));
          band.rear.walls = wallSegmentsAroundOpenings(W, bandBottom, rearTop, band.rear.openings);
        }
      }
    }
    if (compound) {
      band.rear.walls.push({ center: 0, length: W, bottom: bandBottom, height: bandTop - bandBottom });
    }
    bands.push(band);
  }

  const strips: StructureEaveStrip[] = [
    { face: "front", y: eaveLevels.stripCentre, height: eaveLevels.stripHeight },
    { face: "rear", y: eaveLevels.stripCentre, height: eaveLevels.stripHeight },
  ];
  const front: StructureFace = {
    axis: "x",
    plane: D / 2,
    length: W,
    wallHead: headAt(D / 2 - 0.05),
    wallNormal: [-0.32, 0],
    endWalls: true,
    columns: frontColumnsAll,
    beams: frontBeams,
    openings: [door],
    walls: frontWalls,
  };
  const rear: StructureFace = {
    axis: "x",
    plane: -D / 2,
    length: W,
    wallHead: rearHead,
    wallNormal: [0, 0.32],
    endWalls: true,
    columns: rearColumnsAll,
    beams: rearBeams,
    openings: compound ? [] : [rearOpening],
    walls: rearWalls,
  };
  const side: StructureFace = {
    axis: "z",
    plane: W / 2,
    length: D,
    wallHead: bodyTop,
    wallNormal: [-0.32, 0],
    endWalls: true,
    columns: sideColumnsAll,
    beams: sideBeams,
    openings: [],
    walls: sideWalls,
  };

  return {
    width: W,
    depth: D,
    floors,
    plinthTop,
    bodyTop,
    eavePostTop,
    eave: {
      slabTop: eaveLevels.slabTop,
      slabBottom: eaveLevels.slabBottom,
      stripCentre: eaveLevels.stripCentre,
      stripHeight: eaveLevels.stripHeight,
      length: metrics.halfWidth * 2,
      halfDepth: metrics.halfDepth,
    },
    roof: {
      form: "gable",
      rise: RISE,
      frontUnderside: headAt(D / 2 - 0.05),
      rearUnderside: rearHead,
      ridgeUnderside: bodyTop + roofUndersideAt(spec, 0, 0),
      roofTop: bodyTop + RISE,
      strips,
      tileCapY: eaveLevels.stripCentre,
      gableInfill: { base: eaveLevels.slabTop, apex: bodyTop + Math.max(0, RISE - ROOF_THICKNESS) },
    },
    ridge: { y: bodyTop + RISE + 0.06, height: 0.26, length: metrics.ridgeHalf * 2 + 0.2 },
    front,
    rear,
    side,
    storeys,
    bands,
  };
}

function street(options: FixtureOptions = {}): StreetStructureInput {
  return { ...snapshot(options), buildingId: "street-1" };
}

function block(options: FixtureOptions = {}): BlockStructureInput {
  return {
    ...snapshot({ compound: true, plinthTop: BLOCK_PLINTH, ...options }),
    buildingId: "block-1",
    part: "main-hall",
  };
}

const codes = (violations: Violation[]): string[] => violations.map((violation) => violation.code);

describe("structure-check · 街屋", () => {
  it("正例：渲染器算出来的一层街屋九条规则全部通过", () => {
    expect(checkStreetBuilding(street())).toEqual([]);
  });

  it("正例：两层街屋带上层窗洞也全部通过", () => {
    expect(checkStreetBuilding(street({ floors: 2, bodyTop: 7 }))).toEqual([]);
  });

  it("反例 column-foot：柱础悬空在台基之上", () => {
    const input = street();
    input.front.columns[0].plinth = { foot: 0.62, top: 0.84 };
    const found = checkStreetBuilding(input);
    expect(codes(found)).toContain("column-foot");
    expect(found.some((violation) => violation.message.includes("柱础悬空"))).toBe(true);
    expect(found[0].anchor).toHaveLength(3);
  });

  it("反例 column-head：柱顶与额枋脱空", () => {
    const input = street();
    input.front.columns[0].head -= 0.25;
    expect(codes(checkStreetBuilding(input))).toContain("column-head");
  });

  it("反例 column-window：洞口压住柱身", () => {
    const input = street();
    input.front.openings.push({ kind: "window", start: -1.2, end: -0.8, bottom: 1.0, top: 2.0 });
    expect(codes(checkStreetBuilding(input))).toContain("column-window");
  });

  it("反例 column-wall：墙头高出屋面底", () => {
    const input = street();
    input.front.walls.push({ center: 2, length: 1, bottom: input.plinthTop, height: 3.4 });
    expect(codes(checkStreetBuilding(input))).toContain("column-wall");
  });

  it("反例 beam-column：梁枋两端没有支承", () => {
    const input = street();
    input.front.endWalls = false;
    input.front.beams.push({ y: 2, height: 0.2, start: 1.5, end: 2.5 });
    const found = checkStreetBuilding(input);
    expect(codes(found)).toContain("beam-column");
    expect(found.some((violation) => violation.message.includes("支承不足"))).toBe(true);
  });

  it("反例 gable：山墙柱顶穿透屋面", () => {
    const input = street();
    input.side.columns[0].head = (input.side.columns[0].headroom ?? 0) + 0.2;
    expect(codes(checkStreetBuilding(input))).toContain("gable");
  });

  it("反例 eave：后檐檐口条标高与板中不符", () => {
    const input = street();
    input.roof.strips[1].y += 0.1;
    const found = checkStreetBuilding(input);
    expect(codes(found)).toContain("eave");
    expect(found.some((violation) => violation.message.includes("檐口标高不一致"))).toBe(true);
  });

  it("反例 roof：正脊悬在屋面之上", () => {
    const input = street();
    const ridge = input.ridge;
    expect(ridge).not.toBeNull();
    input.ridge = { y: (ridge as { y: number }).y + 0.5, height: 0.26, length: 8.2 };
    const found = checkStreetBuilding(input);
    expect(codes(found)).toContain("roof");
    expect(found.some((violation) => violation.message.includes("正脊悬空"))).toBe(true);
  });

  it("反例 multi-storey：楼层段数少了", () => {
    const input = street({ floors: 2, bodyTop: 7 });
    input.bands = [];
    const found = checkStreetBuilding(input);
    expect(codes(found)).toContain("multi-storey");
    expect(found.some((violation) => violation.message.includes("楼层面貌不符"))).toBe(true);
  });
});

describe("structure-check · 组团", () => {
  it("正例：一层厅堂（后檐无柱、山墙到顶）通过", () => {
    expect(checkCompoundBlock(block())).toEqual([]);
  });

  it("正例：两层厅堂的顶层柱头顶到额枋底，九条规则全部通过", () => {
    // 顶层 band 的上界就是 eavePostTop，柱顶不该再让出楼板梁的高度。
    expect(checkCompoundBlock(block({ floors: 2, bodyTop: 7 }))).toEqual([]);
  });

  it("反例 column-head：上层柱头顶短 0.28 就与额枋脱空", () => {
    const input = block({ floors: 2, bodyTop: 7 });
    const top = input.bands[input.bands.length - 1];
    top.front.columns[0].head -= 0.28;
    const found = checkCompoundBlock(input);
    expect(codes(found)).toContain("column-head");
    expect(found.some((violation) => violation.message.includes("柱顶与梁底脱空"))).toBe(true);
  });

  it("反例 column-head：抽掉后枋就没有檐口梁", () => {
    const input = block();
    input.rear.beams = [];
    const found = checkCompoundBlock(input);
    expect(codes(found)).toContain("column-head");
    expect(found.some((violation) => violation.message.includes("没有檐口梁"))).toBe(true);
  });

  it("反例 multi-storey：上层柱挪出下层柱位", () => {
    const input = block({ floors: 2, bodyTop: 7 });
    input.bands[0].front.columns[0].x += 0.3;
    expect(codes(checkCompoundBlock(input))).toContain("multi-storey");
  });
});

// 每条规则再给一个贴着容差边界的正例：只挪到「还合法」的最后一格，
// 证明规则判的是几何关系，不是把正常做法也报成缺陷。
describe("structure-check · 九条规则的容差边界正例", () => {
  it("正例 column-foot：柱础座面正好压在台基面上", () => {
    const input = street();
    const columns = input.front.columns.filter((column) => column.plinth !== undefined);
    const target = columns[0] as StructureColumn & { plinth: { foot: number; top: number } };
    target.plinth = { foot: input.plinthTop, top: input.plinthTop + 0.22 };
    expect(codes(checkStreetBuilding(input))).not.toContain("column-foot");
  });

  it("正例 column-head：柱顶差 0.01 仍在落榫容差内", () => {
    const input = street();
    input.front.columns[0].head = input.eavePostTop - 0.01;
    expect(codes(checkStreetBuilding(input))).not.toContain("column-head");
  });

  it("正例 column-window：洞口边缘离柱身 0.004 未真正相交", () => {
    const input = street();
    const column = input.front.columns[0];
    input.front.openings.push({
      kind: "window",
      start: column.x - 0.27,
      end: column.x - column.width / 2 - 0.004,
      bottom: 1.0,
      top: 2.0,
    });
    expect(codes(checkStreetBuilding(input))).not.toContain("column-window");
  });

  it("正例 column-wall：墙头高出 0.03 仍在缝宽容差内", () => {
    const input = street();
    expect(input.front.wallHead).toBeDefined();
    const top = (input.front.wallHead as number) + 0.03;
    input.front.walls.push({ center: 2, length: 1, bottom: input.plinthTop, height: top - input.plinthTop });
    expect(codes(checkStreetBuilding(input))).not.toContain("column-wall");
  });

  it("正例 beam-column：梁枋出挑正好 0.35 不报过大", () => {
    const input = street();
    input.front.beams.push({ y: 2, height: 0.2, start: -(input.width / 2 + 0.35), end: input.width / 2 + 0.35 });
    expect(codes(checkStreetBuilding(input))).not.toContain("beam-column");
  });

  it("正例 gable：填板顶底各差 0.019 仍在贴面容差内", () => {
    const input = street();
    const infill = input.roof.gableInfill;
    expect(infill).not.toBeNull();
    input.roof.gableInfill = { base: input.eave.slabTop + 0.019, apex: input.roof.ridgeUnderside - 0.019 };
    expect(codes(checkStreetBuilding(input))).not.toContain("gable");
  });

  it("正例 eave：檐口条中心偏 0.004 仍算同一标高", () => {
    const input = street();
    input.roof.strips[1].y = input.eave.stripCentre + 0.004;
    expect(codes(checkStreetBuilding(input))).not.toContain("eave");
  });

  it("正例 roof：正脊底正好压在屋面上皮容差上", () => {
    const input = street();
    input.ridge = { y: input.roof.roofTop + 0.005 + 0.13, height: 0.26, length: 8.2 };
    expect(codes(checkStreetBuilding(input))).not.toContain("roof");
  });

  it("正例 multi-storey：顶层标高差 0.03 仍在落榫容差内", () => {
    const input = street({ floors: 2, bodyTop: 7 });
    input.storeys[input.storeys.length - 1] = input.eavePostTop - 0.03;
    expect(codes(checkStreetBuilding(input))).not.toContain("multi-storey");
  });
});
