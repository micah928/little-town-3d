import { describe, expect, it } from "vitest";
import {
  NORTHERN_SONG_STYLE,
  STYLE_PRESETS,
} from "../../src/data/styles/northern-song/style-config";
import {
  ARCHETYPE_RULES,
  TIMBER_SYSTEM,
  archetypeMaterials,
} from "../../src/data/styles/northern-song/architecture-config";
import { NORTHERN_SONG_STREETS } from "../../src/data/styles/northern-song/street-config";
import { BIANJING_RIVER, DOCK_TYPES } from "../../src/data/styles/northern-song/river-config";
import { SIGNAGE_ENTRIES } from "../../src/data/styles/northern-song/commerce-config";
import { HISTORICAL_PROP_RULES } from "../../src/data/styles/northern-song/props-config";
import { NORTHERN_SONG_MATERIALS } from "../../src/data/styles/northern-song/material-config";

const HEX = /^#[0-9A-Fa-f]{6}$/;

describe("北宋汴京风格预设", () => {
  it("同时提供现代小镇与北宋汴京两种风格", () => {
    const ids = STYLE_PRESETS.map((p) => p.id);
    expect(ids).toContain("default-modern");
    expect(ids).toContain("northern-song-bianjing");
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("北宋风格声明了朝代与河道、市场的开启状态", () => {
    expect(NORTHERN_SONG_STYLE.id).toBe("northern-song-bianjing");
    expect(NORTHERN_SONG_STYLE.period).toBe("northern-song");
    expect(NORTHERN_SONG_STYLE.urbanForm.riverEnabled).toBe(true);
    expect(NORTHERN_SONG_STYLE.urbanForm.marketEnabled).toBe(true);
    expect(NORTHERN_SONG_STYLE.architecture.eavesDepth).toBeGreaterThan(0.5);
  });

  it("十二类建筑原型齐全且尺寸区间合法", () => {
    const archetypes = Object.keys(ARCHETYPE_RULES);
    expect(archetypes).toHaveLength(12);
    for (const [name, rule] of Object.entries(ARCHETYPE_RULES)) {
      expect(rule.width[0], name).toBeLessThanOrEqual(rule.width[1]);
      expect(rule.depth[0], name).toBeLessThanOrEqual(rule.depth[1]);
      expect(rule.floors[0], name).toBeLessThanOrEqual(rule.floors[1]);
      // Landmarks are placed on reserved blocks, not drawn from the zone bag,
      // so their weight is zero while every street archetype keeps a share.
      expect(rule.weight, name).toBeGreaterThanOrEqual(0);
      expect(rule.roof.length, name).toBeGreaterThan(0);
    }
  });

  it("四合院、衙门、学堂与寺庙是独立原型", () => {
    for (const landmark of ["courtyard-mansion", "yamen", "school", "temple"] as const) {
      const rule = ARCHETYPE_RULES[landmark];
      expect(rule, landmark).toBeDefined();
      expect(rule.weight, landmark).toBe(0);
      expect(rule.storefront, landmark).toBe(false);
    }
    expect(ARCHETYPE_RULES["courtyard-mansion"].courtyard).toBe(true);
  });

  it("屋顶形制都落在风格声明允许的范围内", () => {
    const allowed = new Set(NORTHERN_SONG_STYLE.architecture.roofStyle);
    for (const rule of Object.values(ARCHETYPE_RULES)) {
      for (const roof of rule.roof) expect(allowed.has(roof)).toBe(true);
    }
  });

  it("斗拱只留给高等级建筑", () => {
    expect(TIMBER_SYSTEM.bracketArchetypes).toContain("restaurant");
    expect(TIMBER_SYSTEM.bracketArchetypes).not.toContain("house");
    expect(TIMBER_SYSTEM.bracketArchetypes).not.toContain("storefront");
  });

  it("街巷尺度落在任务书区间内", () => {
    expect(NORTHERN_SONG_STREETS["market-main"].width).toBeGreaterThanOrEqual(8);
    expect(NORTHERN_SONG_STREETS["market-main"].width).toBeLessThanOrEqual(12);
    expect(NORTHERN_SONG_STREETS.connector.width).toBeGreaterThanOrEqual(5);
    expect(NORTHERN_SONG_STREETS.connector.width).toBeLessThanOrEqual(7);
    expect(NORTHERN_SONG_STREETS.alley.width).toBeGreaterThanOrEqual(3);
    expect(NORTHERN_SONG_STREETS.alley.width).toBeLessThanOrEqual(5);
    // 沿河街按任务书的"河岸步道"尺度校核：车行宽度 + 两侧人行道总宽 3–6m。
    expect(NORTHERN_SONG_STREETS.riverside.width).toBeGreaterThanOrEqual(3);
    expect(NORTHERN_SONG_STREETS.riverside.width).toBeLessThanOrEqual(6);
    expect(
      NORTHERN_SONG_STREETS.riverside.width + NORTHERN_SONG_STREETS.riverside.sidewalk * 2
    ).toBeLessThanOrEqual(6);
  });

  it("材质色板全部是合法十六进制色值", () => {
    for (const [name, value] of Object.entries(NORTHERN_SONG_MATERIALS)) {
      expect(value, name).toMatch(HEX);
    }
  });

  it("河道配置的走廊宽度不超过地图深度", () => {
    const halfCorridor = BIANJING_RIVER.width / 2 + BIANJING_RIVER.bankWidth;
    expect(BIANJING_RIVER.samples).toBeGreaterThanOrEqual(9);
    expect(halfCorridor * 2).toBeLessThan(200);
    expect(BIANJING_RIVER.meanderAmplitude + halfCorridor).toBeLessThan(100);
    expect(Object.keys(DOCK_TYPES)).toEqual(["cargo", "passenger", "small-pier"]);
  });

  it("招牌文案互不重复且都挂在已知原型上", () => {
    const boards = SIGNAGE_ENTRIES.map((e) => e.board);
    expect(new Set(boards).size).toBe(boards.length);
    const archetypes = new Set(Object.keys(ARCHETYPE_RULES));
    for (const entry of SIGNAGE_ENTRIES) {
      expect(entry.board.length).toBeGreaterThan(0);
      expect(entry.mark.length).toBeGreaterThan(0);
      expect(entry.archetypes.length).toBeGreaterThan(0);
      for (const a of entry.archetypes) expect(archetypes.has(a)).toBe(true);
    }
  });

  it("道具规则覆盖全部历史道具种类", () => {
    // 20 street/dock prop kinds + flower-bed + grass-tuft from V1.2.7.
    expect(Object.keys(HISTORICAL_PROP_RULES)).toHaveLength(22);
    for (const [name, rule] of Object.entries(HISTORICAL_PROP_RULES)) {
      expect(rule.scale[0], name).toBeLessThanOrEqual(rule.scale[1]);
      expect(rule.clearance, name).toBeGreaterThanOrEqual(0);
    }
  });

  it("原型材质解析为墙、木、瓦三色", () => {
    const materials = archetypeMaterials("restaurant");
    expect(materials.wall).toMatch(HEX);
    expect(materials.timber).toMatch(HEX);
    expect(materials.roof).toMatch(HEX);
  });
});
