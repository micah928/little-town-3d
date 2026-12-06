import { describe, expect, it } from "vitest";
import { generateTown } from "../../src/world/generation";
import { DEFAULT_TOWN_CONFIG } from "../../src/world/config";
import { NORTHERN_SONG_STREETS } from "../../src/data/styles/northern-song/street-config";
import { riverDistance } from "../../src/world/river/river-geometry";
import { cityConfig } from "../../src/world/city-scale";

const CONFIG = { ...DEFAULT_TOWN_CONFIG, stylePreset: "northern-song-bianjing" as const, seed: "little-town-001" };
const world = generateTown({ config: CONFIG });
const river = world.river!;

function sampleEdge(points: Array<{ x: number; z: number }>): Array<{ x: number; z: number }> {
  const samples: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    for (const t of [0.25, 0.5, 0.75]) {
      samples.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
    }
  }
  return samples;
}

describe("历史街巷路网", () => {
  it("没有任何孤立节点", () => {
    const referenced = new Set<string>();
    for (const edge of world.roads.edges) {
      referenced.add(edge.fromNodeId);
      referenced.add(edge.toNodeId);
    }
    const orphans = world.roads.nodes.filter((n) => !referenced.has(n.id));
    expect(orphans.map((n) => n.id)).toEqual([]);
  });

  it("每条边都引用存在的节点", () => {
    const ids = new Set(world.roads.nodes.map((n) => n.id));
    for (const edge of world.roads.edges) {
      expect(ids.has(edge.fromNodeId), edge.id).toBe(true);
      expect(ids.has(edge.toNodeId), edge.id).toBe(true);
      expect(edge.points.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("路网规模足以支撑街区", () => {
    expect(world.roads.nodes.length).toBeGreaterThanOrEqual(30);
    expect(world.roads.edges.length).toBeGreaterThanOrEqual(15);
  });

  it("除桥面外没有道路横穿水面", () => {
    for (const edge of world.roads.edges) {
      const inWater = sampleEdge(edge.points).filter(
        (p) => riverDistance(river, p) < river.width / 2
      );
      if (inWater.length === 0) continue;
      expect(edge.label, `${edge.id} 穿越水面却不是桥面`).toBeTruthy();
    }
  });

  it("七期城市规模下，非桥道路也不会跨过河面", () => {
    const city = generateTown({ config: cityConfig("stage7") });
    const cityRiver = city.river!;
    const crossing = city.roads.edges.filter((edge) => {
      if (edge.streetClass === "bridge-approach") return false;
      return sampleEdge(edge.points).some(
        (p) => riverDistance(cityRiver, p) < cityRiver.width / 2
      );
    });
    expect(crossing.map((edge) => edge.id)).toEqual([]);
  });

  it("存在商业主街与两条沿河街，构成 2–3 条核心商业街", () => {
    const classes = world.roads.edges.map((e) => e.streetClass);
    expect(classes.filter((c) => c === "market-main").length).toBeGreaterThanOrEqual(1);
    expect(classes.filter((c) => c === "riverside").length).toBeGreaterThanOrEqual(2);
    const commercialStreets = new Set(
      world.roads.edges
        .filter((e) => e.streetClass === "market-main" || e.streetClass === "riverside")
        .map((e) => (e.streetClass === "riverside" ? `riverside-${e.points[0].z}` : "market-main"))
    );
    expect(commercialStreets.size).toBeGreaterThanOrEqual(2);
    expect(commercialStreets.size).toBeLessThanOrEqual(3);
  });

  it("巷道宽度与街巷规则一致", () => {
    for (const edge of world.roads.edges) {
      if (!edge.streetClass) continue;
      if (edge.label) continue;
      expect(edge.width, edge.id).toBe(NORTHERN_SONG_STREETS[edge.streetClass].width);
    }
  });

  it("道路节点都在城市边界内", () => {
    for (const node of world.roads.nodes) {
      expect(node.position.x).toBeGreaterThanOrEqual(world.bounds.minX - 0.01);
      expect(node.position.x).toBeLessThanOrEqual(world.bounds.maxX + 0.01);
      expect(node.position.z).toBeGreaterThanOrEqual(world.bounds.minZ - 0.01);
      expect(node.position.z).toBeLessThanOrEqual(world.bounds.maxZ + 0.01);
    }
  });

  it("同种子两次生成的路网完全一致", () => {
    const again = generateTown({ config: CONFIG });
    expect(again.roads).toEqual(world.roads);
  });
});
