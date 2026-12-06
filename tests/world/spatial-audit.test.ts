import { describe, expect, it } from "vitest";
import { cityConfig } from "../../src/world/city-scale";
import { generateTown } from "../../src/world/generation";
import { buildWalkNetwork } from "../../src/world/navigation/walk-network-generator";
import {
  SPATIAL_COVERAGE,
  auditTown,
  auditTownReport,
  compoundWallBoxes,
  measureEaveRatios,
  type SpatialAuditCount,
  type SpatialAuditReport,
  type SpatialIssue,
} from "../../src/world/spatial-audit";
import type { Building, TownWorld } from "../../src/world/types";
import { buildWaterwayNetwork } from "../../src/world/waterway/waterway-generator";

type ScaleId = "stage6" | "stage7";

function auditScale(scale: ScaleId): { town: TownWorld; report: SpatialAuditReport } {
  const town = generateTown({ config: cityConfig(scale) });
  const walk = buildWalkNetwork(town);
  const waterway = buildWaterwayNetwork(town);
  const report = auditTownReport({ town, walkNetwork: walk.network, waterway: waterway.network });
  return { town, report };
}

const STAGE7 = auditScale("stage7");
const STAGE6 = auditScale("stage6");

// S6 baseline (lead-updated 2026-11-26 after the eave cap, tree clearance and
// berth relocation). Superseded values: stage7 53/0/72/13/0/0/6/0/0,
// stage6 30/0/35/16/2/0/5/0/0. The warns that remain are informational: an eave
// hung over a 0.6 m riverside pavement cannot clear a 4.8 m carriageway
// (overhang floor 1.0 m), and 57 stage7 door-blocked warns are shop awnings that
// are meant to sit above the door.
const STAGE7_COUNTS: Record<string, number> = {
  "building-in-road": 47,
  "building-out-of-lot": 0,
  "door-blocked": 57,
  "tree-in-building": 0,
  "pedestrian-through-wall": 0,
  "boat-in-dock": 0,
  "bridge-river-seam": 0,
  "stair-placement": 1,
  "compound-wall-misaligned": 0,
};

const STAGE6_COUNTS: Record<string, number> = {
  "building-in-road": 27,
  "building-out-of-lot": 0,
  "door-blocked": 30,
  "tree-in-building": 0,
  "pedestrian-through-wall": 2,
  "boat-in-dock": 0,
  "bridge-river-seam": 0,
  "stair-placement": 0,
  "compound-wall-misaligned": 0,
};

// Footprints still inside a carriageway. Root cause is a street-block index bug
// (src/world/historical-streets/historical-block-generator.ts:52 locks the east
// setback of every block to BOUNDARY_INSET); repairing it re-lays 32 blocks and
// breaks the building-id contract, so the four are pinned as known defects.
const STAGE7_ROAD_ERROR_IDS = ["bldg-0044", "bldg-0081", "bldg-0114", "bldg-0144"];

// The only entrance stair that reaches past the 0.25 m kerb tolerance. It is the
// same building as one of the road intrusions (bldg-0114, 2.48 m), so this is
// the stair following its wall, not a second defect.
const STAGE7_STAIR_IDS = ["bldg-0114"];

function errorsByCode(report: SpatialAuditReport): Record<string, number> {
  return Object.fromEntries(report.counts.map((row) => [row.code, row.error]));
}

function quantile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * p)));
  return sorted[index];
}

function formatCounts(counts: readonly SpatialAuditCount[]): string {
  return counts.map((row) => `${row.code.padEnd(26)} count=${String(row.count).padStart(4)}  subjects=${String(row.subjectCount).padStart(3)}  error=${row.error} warn=${row.warn}`).join("\n");
}

function formatTop(issues: readonly SpatialIssue[], limit: number): string {
  return issues
    .slice(0, limit)
    .map(
      (issue, index) =>
        `${String(index + 1).padStart(2)}. ${issue.code} ${issue.severity} ${issue.subjectId} @ (${issue.position.x.toFixed(2)}, ${issue.position.z.toFixed(2)}) ${issue.measure.toFixed(3)} m — ${issue.note}`,
    )
    .join("\n");
}

function syntheticTown(building: Building, extraProps: TownWorld["props"], roadZ: number): TownWorld {
  const config = cityConfig("stage6");
  return {
    id: "synthetic",
    seed: "synthetic",
    config,
    bounds: { minX: -60, maxX: 60, minZ: -60, maxZ: 60 },
    roads: {
      nodes: [],
      edges: [
        {
          id: "road-main",
          fromNodeId: "n0",
          toNodeId: "n1",
          type: "local",
          width: 8,
          points: [
            { x: -40, z: roadZ },
            { x: 40, z: roadZ },
          ],
          streetClass: "connector",
        },
      ],
    },
    blocks: [
      {
        id: "block-0",
        polygon: [
          { x: -30, z: -30 },
          { x: 30, z: -30 },
          { x: 30, z: 30 },
          { x: -30, z: 30 },
        ],
        center: { x: 0, z: 0 },
        area: 3600,
        zone: "commercial",
        parcelIds: ["parcel-0"],
      },
    ],
    parcels: [
      {
        id: "parcel-0",
        blockId: "block-0",
        polygon: [
          { x: -20, z: -20 },
          { x: 20, z: -20 },
          { x: 20, z: 20 },
          { x: -20, z: 20 },
        ],
        center: { x: 0, z: 0 },
        area: 1600,
        zone: "commercial",
        setback: 1.2,
        buildingId: building.id,
        frontageRoadId: "road-main",
      },
    ],
    buildings: [building],
    greenSpaces: [],
    props: extraProps,
  };
}

function syntheticBuilding(z: number): Building {
  return {
    id: "b-0",
    parcelId: "parcel-0",
    blockId: "block-0",
    zone: "commercial",
    type: "shop",
    position: { x: 0, y: 0, z },
    width: 8,
    depth: 6,
    height: 4.2,
    floors: 1,
    rotation: 0,
    roofType: "gabled",
    colorVariant: 0,
    entrance: { x: 0, y: 0, z: z + 3 },
    footprintArea: 48,
  };
}

describe("spatial audit — stage7 / stage6", () => {
  it("prints the nine-class table for stage7 and stage6", () => {
    console.log(`\n[stage7] 建筑 ${STAGE7.town.buildings.length} 栋，道具 ${STAGE7.town.props.length} 件`);
    console.log(formatCounts(STAGE7.report.counts));
    console.log(`\n[stage6] 建筑 ${STAGE6.town.buildings.length} 栋，道具 ${STAGE6.town.props.length} 件`);
    console.log(formatCounts(STAGE6.report.counts));
    const walk7 = buildWalkNetwork(STAGE7.town);
    const water7 = buildWaterwayNetwork(STAGE7.town);
    console.log(
      `\n[规模] stage7 建筑 ${STAGE7.town.buildings.length}（historical ${STAGE7.town.buildings.filter((b) => b.historical).length}，组团 ${STAGE7.town.buildings.filter((b) => b.historical?.compound).length}）桥 ${STAGE7.town.bridges?.length ?? 0} 码头 ${STAGE7.town.docks?.length ?? 0} 步行边 ${walk7.network.edges.length} 泊位 ${water7.network.slots.length}；stage6 建筑 ${STAGE6.town.buildings.length}`,
    );
    console.log("\n[stage7] 最严重 20 条");
    console.log(formatTop(STAGE7.report.issues, 20));
    console.log("\n[stage6] 最严重 20 条");
    console.log(formatTop(STAGE6.report.issues, 20));
    console.log("\n[stage7] 每类最严重 3 条");
    for (const row of STAGE7.report.counts) {
      const hits = STAGE7.report.issues.filter((issue) => issue.code === row.code).slice(0, 3);
      console.log(`--- ${row.code} (${row.count}) ---`);
      console.log(hits.length === 0 ? "  (无命中)" : hits.map((issue) => `  ${issue.subjectId} @ (${issue.position.x.toFixed(2)}, ${issue.position.z.toFixed(2)}) ${issue.measure.toFixed(3)} m — ${issue.note}`).join("\n"));
    }
    console.log("\n[stage6] 每类最严重 3 条");
    for (const row of STAGE6.report.counts) {
      const hits = STAGE6.report.issues.filter((issue) => issue.code === row.code).slice(0, 3);
      console.log(`--- ${row.code} (${row.count}) ---`);
      console.log(hits.length === 0 ? "  (无命中)" : hits.map((issue) => `  ${issue.subjectId} @ (${issue.position.x.toFixed(2)}, ${issue.position.z.toFixed(2)}) ${issue.measure.toFixed(3)} m — ${issue.note}`).join("\n"));
    }
    expect(STAGE7.report.counts).toHaveLength(SPATIAL_COVERAGE.length);
  });

  it("gives every class a count row, including the zero ones", () => {
    for (const report of [STAGE7.report, STAGE6.report]) {
      expect(report.counts.map((row) => row.code)).toEqual(SPATIAL_COVERAGE.map((row) => row.code));
      const stair = report.counts.find((row) => row.code === "stair-placement");
      expect(stair?.count).toBe(report === STAGE7.report ? 1 : 0);
    }
  });

  it("is deterministic and JSON-safe", () => {
    const again = auditScale("stage7");
    expect(JSON.stringify(again.report.issues)).toBe(JSON.stringify(STAGE7.report.issues));
    for (const issue of STAGE7.report.issues) {
      expect(Number.isFinite(issue.measure)).toBe(true);
      expect(Number.isFinite(issue.position.x)).toBe(true);
      expect(Number.isFinite(issue.position.z)).toBe(true);
      expect(Object.keys(issue).sort()).toEqual(["code", "measure", "note", "otherIds", "position", "severity", "subjectId"]);
    }
  });

  it("reports the per-class counts", () => {
    const table = (report: SpatialAuditReport) =>
      Object.fromEntries(report.counts.map((row) => [row.code, row.count]));
    expect(table(STAGE7.report)).toEqual(STAGE7_COUNTS);
    expect(table(STAGE6.report)).toEqual(STAGE6_COUNTS);
  });

  it("keeps every owned class free of errors, and only the known road defects", () => {
    expect(errorsByCode(STAGE7.report)).toEqual({
      "building-in-road": 4,
      "building-out-of-lot": 0,
      "door-blocked": 0,
      "tree-in-building": 0,
      "pedestrian-through-wall": 0,
      "boat-in-dock": 0,
      "bridge-river-seam": 0,
      "stair-placement": 1,
      "compound-wall-misaligned": 0,
    });
    expect(errorsByCode(STAGE6.report)).toEqual({
      "building-in-road": 2,
      "building-out-of-lot": 0,
      "door-blocked": 0,
      "tree-in-building": 0,
      "pedestrian-through-wall": 0,
      "boat-in-dock": 0,
      "bridge-river-seam": 0,
      "stair-placement": 0,
      "compound-wall-misaligned": 0,
    });
    const roadErrors = STAGE7.report.issues
      .filter((issue) => issue.code === "building-in-road" && issue.severity === "error")
      .map((issue) => issue.subjectId)
      .sort();
    expect(roadErrors).toEqual(STAGE7_ROAD_ERROR_IDS);
    const stairIds = STAGE7.report.issues
      .filter((issue) => issue.code === "stair-placement")
      .map((issue) => issue.subjectId)
      .sort();
    expect(stairIds).toEqual(STAGE7_STAIR_IDS);
  });

  it("measures eave overhang against the street it faces", () => {
    const ratios = measureEaveRatios(STAGE7.town);
    expect(ratios.length).toBeGreaterThan(100);
    const values = ratios.map((row) => row.ratio);
    console.log(
      `\n[eaves] n=${ratios.length} median=${quantile(values, 0.5).toFixed(3)} p75=${quantile(values, 0.75).toFixed(3)} max=${quantile(values, 1).toFixed(3)}`,
      `overhang=${quantile(ratios.map((row) => row.overhang), 0.5).toFixed(2)}..${quantile(ratios.map((row) => row.overhang), 1).toFixed(2)} m`,
    );
    console.log(
      [...new Set(ratios.map((row) => row.streetClass))]
        .map((streetClass) => {
          const rows = ratios.filter((row) => row.streetClass === streetClass);
          const shares = rows.map((row) => row.ratio);
          return `${streetClass}: n=${rows.length} street=${rows[0].streetWidth} m median=${quantile(shares, 0.5).toFixed(3)} max=${quantile(shares, 1).toFixed(3)}`;
        })
        .join("\n"),
    );
    expect(quantile(values, 0.5)).toBeGreaterThan(0.15);
    expect(quantile(values, 1)).toBeLessThan(0.6);
  });
});

describe("spatial audit — positive and negative controls", () => {
  it("hits a building that stands in the road and a tree inside a building", () => {
    const town = syntheticTown(
      syntheticBuilding(0),
      [
        {
          id: "prop-tree-0",
          kind: "tree",
          position: { x: 0, y: 0, z: 0 },
          rotation: 0,
          scale: 1,
        },
      ],
      0,
    );
    const issues = auditTown({ town });
    const codes = issues.map((issue) => issue.code);
    expect(codes).toContain("building-in-road");
    expect(codes).toContain("tree-in-building");
    expect(codes).not.toContain("building-out-of-lot");
    const road = issues.find((issue) => issue.code === "building-in-road");
    expect(road?.measure).toBeCloseTo(4, 1);
  });

  it("stays silent on a clean lot", () => {
    const town = syntheticTown(
      syntheticBuilding(9),
      [
        {
          id: "prop-tree-clean",
          kind: "tree",
          position: { x: 0, y: 0, z: 17 },
          rotation: 0,
          scale: 1,
        },
      ],
      22,
    );
    const walk = buildWalkNetwork(town);
    const issues = auditTown({ town, walkNetwork: walk.network });
    expect(issues).toEqual([]);
  });

  it("measures the entrance stair against the kerb, and stays quiet when it clears", () => {
    // 台阶此前是渲染器内联几何，审计看不见（SPATIAL_COVERAGE 里 decidable:false）。
    // 夹具取一栋真街屋（house 没有 storefront ⇒ 单级踏跺，外缘 = depth/2 + 0.28 + 0.22），
    // 只挪位置不动尺寸：路缘压在踏跺外 0.3 m 处应当报一条，退到 3 m 外应当消失。
    const source = STAGE7.town.buildings.find(
      (item) => item.historical && !item.historical.compound && !item.historical.facade.storefrontEnabled,
    );
    expect(source).toBeDefined();
    const building = {
      ...source!,
      id: "b-stair",
      position: { x: 0, y: 0, z: 0 },
      rotation: 0,
      entrance: { x: 0, y: 0, z: source!.depth / 2 },
    };
    const outer = building.depth / 2 + 0.5;
    const halfRoad = 4; // syntheticTown 的车行道固定宽 8 m
    const hit = auditTown({ town: syntheticTown(building, [], outer + halfRoad - 0.3) });
    const stairs = hit.filter((issue) => issue.code === "stair-placement");
    expect(stairs).toHaveLength(1);
    expect(stairs[0].subjectId).toBe("b-stair");
    expect(stairs[0].severity).toBe("warn");
    expect(stairs[0].measure).toBeCloseTo(0.3, 1);

    const clear = auditTown({ town: syntheticTown(building, [], outer + halfRoad + 1) });
    expect(clear.filter((issue) => issue.code === "stair-placement")).toEqual([]);
  });

  it("puts every compound wall inside its own footprint", () => {
    // 院墙此前不在门口障碍表里（审计自己申报的盲区）。矩形的局部→世界换算靠 |cos|/|sin| 换轴，
    // 一旦换错轴，转角处那几段墙会跑到footprint之外几米，条目数也归零 —— 两个断言都能抓住。
    let walls = 0;
    let compounds = 0;
    for (const scale of [STAGE7, STAGE6]) {
      for (const building of scale.town.buildings) {
        const boxes = compoundWallBoxes(building);
        if (boxes.length === 0) continue;
        compounds += 1;
        walls += boxes.length;
        const hull = {
          minX: building.position.x - Math.max(building.width, building.depth) / 2 - 2,
          maxX: building.position.x + Math.max(building.width, building.depth) / 2 + 2,
          minZ: building.position.z - Math.max(building.width, building.depth) / 2 - 2,
          maxZ: building.position.z + Math.max(building.width, building.depth) / 2 + 2,
        };
        for (const wall of boxes) {
          expect(wall.ownerId).toBe(building.id);
          expect(wall.box.maxX).toBeGreaterThan(wall.box.minX);
          expect(wall.box.maxZ).toBeGreaterThan(wall.box.minZ);
          expect(wall.box.minX).toBeGreaterThanOrEqual(hull.minX);
          expect(wall.box.maxX).toBeLessThanOrEqual(hull.maxX);
          expect(wall.box.minZ).toBeGreaterThanOrEqual(hull.minZ);
          expect(wall.box.maxZ).toBeLessThanOrEqual(hull.maxZ);
        }
      }
    }
    expect(compounds).toBeGreaterThan(0);
    expect(walls).toBeGreaterThanOrEqual(compounds * 2);
  });
});
