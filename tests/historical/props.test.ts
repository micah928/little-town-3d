import { describe, expect, it } from "vitest";
import { generateTown } from "../../src/world/generation";
import { DEFAULT_TOWN_CONFIG } from "../../src/world/config";
import { HISTORICAL_PROP_RULES } from "../../src/data/styles/northern-song/props-config";
import { riverDistance } from "../../src/world/river/river-geometry";

const CONFIG = { ...DEFAULT_TOWN_CONFIG, stylePreset: "northern-song-bianjing" as const, seed: "little-town-001" };
const world = generateTown({ config: CONFIG });
const river = world.river!;
const known = new Set(Object.keys(HISTORICAL_PROP_RULES));
/** River rocks are scattered by the bank generator, not the street prop library. */
const bankOnly = new Set(["river-rock"]);

describe("历史街道道具", () => {
  it("道具铺满街道但保持克制", () => {
    expect(world.props.length).toBeGreaterThanOrEqual(100);
    expect(world.props.length).toBeLessThanOrEqual(600);
    expect(world.props.length).toBeLessThan(world.buildings.length * 12);
  });

  it("道具种类都在配置库或河岸生成器内", () => {
    for (const prop of world.props) {
      expect(known.has(prop.kind) || bankOnly.has(prop.kind), prop.kind).toBe(true);
    }
  });

  it("id 唯一且坐标、朝向、尺寸都是有限数", () => {
    const ids = world.props.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const prop of world.props) {
      expect(Number.isFinite(prop.position.x), prop.id).toBe(true);
      expect(Number.isFinite(prop.position.y), prop.id).toBe(true);
      expect(Number.isFinite(prop.position.z), prop.id).toBe(true);
      expect(Number.isFinite(prop.rotation), prop.id).toBe(true);
      expect(prop.scale, prop.id).toBeGreaterThan(0);
      expect(prop.scale, prop.id).toBeLessThan(5);
    }
  });

  it("树木与船只数量符合任务书", () => {
    const trees = world.props.filter((p) => p.kind === "tree");
    const boats = world.props.filter((p) => p.kind === "boat");
    expect(trees.length).toBeGreaterThanOrEqual(20);
    expect(boats.length).toBeGreaterThanOrEqual(3);
    expect(boats.length).toBeLessThanOrEqual(6);
  });

  it("除船只与河石以外，落在河面上的道具必须为 0", () => {
    const inWater = world.props.filter(
      (prop) =>
        prop.kind !== "boat" &&
        prop.kind !== "river-rock" &&
        riverDistance(river, { x: prop.position.x, z: prop.position.z }) < river.width / 2 - 0.6
    );
    expect(inWater.map((p) => (p as { id: string }).id)).toEqual([]);
  });

  it("越出城市边界的道具必须为 0", () => {
    const outside = world.props.filter(
      (prop) =>
        prop.position.x < world.bounds.minX ||
        prop.position.x > world.bounds.maxX ||
        prop.position.z < world.bounds.minZ ||
        prop.position.z > world.bounds.maxZ
    );
    expect(outside.map((p) => (p as { id: string }).id)).toEqual([]);
  });

  it("同种子两次生成的道具完全一致", () => {
    const again = generateTown({ config: CONFIG });
    expect(again.props).toEqual(world.props);
  });
});
