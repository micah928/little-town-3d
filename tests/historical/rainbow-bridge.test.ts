import { describe, expect, it } from "vitest";
import { DEFAULT_TOWN_CONFIG } from "../../src/world/config";
import { BIANJING_RIVER } from "../../src/data/styles/northern-song/river-config";
import { generateRiver } from "../../src/world/river/river-generator";
import {
  ABUTMENT_INSET,
  bridgeBeamSpans,
  bridgeDeckHeight,
  generateBridges,
} from "../../src/world/bridges/rainbow-bridge-generator";
import { validateBridges } from "../../src/world/bridges/bridge-validation";
import { riverCenterAtX } from "../../src/world/river/river-geometry";

const CONFIG = { ...DEFAULT_TOWN_CONFIG, stylePreset: "northern-song-bianjing" as const };
const river = generateRiver(CONFIG, BIANJING_RIVER);
const bridges = generateBridges(river, [
  { id: "bridge-rainbow", name: "虹桥", type: "rainbow", x: -12, roadId: "edge-r", deckWidth: 9 },
  { id: "bridge-east", name: "东便桥", type: "flat", x: 26, roadId: "edge-e", deckWidth: 6 },
]);
const rainbow = bridges.find((b) => b.type === "rainbow")!;

describe("木构虹桥", () => {
  it("至少一座虹桥，且没有中央桥墩", () => {
    expect(bridges.filter((b) => b.type === "rainbow")).toHaveLength(1);
    for (const bridge of bridges) {
      expect(bridge.piers).toHaveLength(0);
    }
  });

  it("跨度按河宽自适应并完全跨过水面", () => {
    for (const bridge of bridges) {
      expect(bridge.span).toBeCloseTo(river.width + ABUTMENT_INSET * 2, 5);
      expect(bridge.span).toBeGreaterThanOrEqual(river.width);
    }
    const wider = generateBridges({ ...river, width: 40 }, [
      { id: "b", name: "宽河桥", type: "rainbow", x: 0, roadId: "e" },
    ])[0];
    expect(wider.span).toBeGreaterThan(rainbow.span);
  });

  it("两端桥台落在岸上而不是水里", () => {
    for (const bridge of bridges) {
      const cz = riverCenterAtX(river, bridge.center.x).z;
      expect(Math.abs(bridge.start.z - cz)).toBeGreaterThanOrEqual(river.width / 2);
      expect(Math.abs(bridge.end.z - cz)).toBeGreaterThanOrEqual(river.width / 2);
      expect(bridge.start.z).toBeLessThan(bridge.end.z);
    }
  });

  it("桥面从两岸抬起，拱顶留出通航净空", () => {
    expect(bridgeDeckHeight(rainbow, 0)).toBeCloseTo(0.55, 5);
    expect(bridgeDeckHeight(rainbow, 1)).toBeCloseTo(0.55, 5);
    const crown = bridgeDeckHeight(rainbow, 0.5);
    expect(crown).toBeGreaterThan(bridgeDeckHeight(rainbow, 0.2));
    expect(crown).toBeGreaterThan(river.depth + 0.8);
    expect(rainbow.archRise).toBeGreaterThan(2);
  });

  it("编木拱由两组交错梁构成", () => {
    const spans = bridgeBeamSpans(rainbow);
    expect(spans.length).toBeGreaterThanOrEqual(12);
    expect(spans.length).toBeLessThanOrEqual(rainbow.beamCount);
    expect(spans.some((s) => s.family === 0)).toBe(true);
    expect(spans.some((s) => s.family === 1)).toBe(true);
    for (const span of spans) {
      expect(span.from).toBeGreaterThanOrEqual(0);
      expect(span.to).toBeLessThanOrEqual(1);
      expect(span.from).toBeLessThan(span.to);
    }
  });

  it("桥宽与梁数来自参数，改宽度不改跨度", () => {
    expect(rainbow.deckWidth).toBe(9);
    expect(bridges[1].deckWidth).toBe(6);
    expect(rainbow.beamCount).toBeGreaterThanOrEqual(8);
    expect(bridges[1].beamCount).toBe(0);
  });

  it("虹桥结构校验通过", () => {
    const result = validateBridges([rainbow], river);
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
  });

  it("每座桥的冠部净空都高于通航要求，整体校验无错", () => {
    const required = river.depth + 0.8;
    for (const bridge of bridges) {
      const crown = bridgeDeckHeight(bridge, 0.5);
      expect(Number.isFinite(crown), bridge.id).toBe(true);
      expect(crown, `${bridge.id} 冠部净空`).toBeGreaterThan(required);
      expect(bridge.navigationClearance, bridge.id).toBeGreaterThan(0);
    }
    const result = validateBridges(bridges, river);
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
  });

  it("次级平桥跨过河面且不设桥墩", () => {
    const flat = bridges.find((b) => b.type === "flat")!;
    expect(flat.span).toBeGreaterThanOrEqual(river.width);
    expect(flat.piers).toHaveLength(0);
    expect(flat.start.z).toBeLessThan(flat.end.z);
  });

  it("同参数两次生成完全一致", () => {
    const again = generateBridges(river, [
      { id: "bridge-rainbow", name: "虹桥", type: "rainbow", x: -12, roadId: "edge-r", deckWidth: 9 },
      { id: "bridge-east", name: "东便桥", type: "flat", x: 26, roadId: "edge-e", deckWidth: 6 },
    ]);
    expect(again).toEqual(bridges);
  });
});
