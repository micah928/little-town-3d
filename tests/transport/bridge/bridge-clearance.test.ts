import { describe, expect, it } from "vitest";
import { generateTown } from "../../../src/world/generation";
import { boatPreset } from "../../../src/world/boats/boat-presets";
import {
  CLEARANCE_SAFETY_MARGIN,
  bridgeClearanceConfig,
  maxPassingHeight,
  needsMastLowering,
} from "../../../src/simulation/bridge-navigation/bridge-clearance";

const town = generateTown({
  config: { seed: "little-town-001", width: 240, depth: 200, stylePreset: "northern-song-bianjing" },
});
const bridges = town.bridges!;
const river = town.river!;

const sortedBridges = [...bridges].sort((a, b) => a.id.localeCompare(b.id));
const configs = sortedBridges.map((bridge) => bridgeClearanceConfig(bridge, river));

describe("bridge clearance", () => {
  it("derives the arch opening from the river and the span", () => {
    expect(configs.length).toBe(bridges.length);
    for (const [index, config] of configs.entries()) {
      const bridge = sortedBridges[index]!;
      const expectedWidth =
        Math.round(Math.min(Math.max(4, river.width - 2), Math.max(4, bridge.span - 4)) * 100) / 100;
      expect(config.bridgeId).toBe(bridge.id);
      expect(config.name).toBe(bridge.name);
      expect(config.openingWidth).toBeCloseTo(expectedWidth, 6);
      expect(config.openingWidth).toBeGreaterThanOrEqual(4);
      expect(config.openingWidth).toBeLessThanOrEqual(river.width);
      expect(config.waterLevel).toBe(0);
      expect(config.approachDistance).toBe(34);
      expect(config.clearanceSafetyMargin).toBe(CLEARANCE_SAFETY_MARGIN);
      expect(config.clearanceSafetyMargin).toBe(0.35);
      expect(config.deckUndersideY).toBeCloseTo(config.deckCrownY - 0.24 - 0.42, 6);
      expect(config.openingHeight).toBeCloseTo(config.deckUndersideY, 3);
      expect(config.openingHeight).toBeGreaterThan(0);
    }
  });

  it("numbers the three town bridges", () => {
    const byId = new Map(configs.map((config) => [config.bridgeId, config]));
    expect(configs.map((config) => config.bridgeId).sort()).toEqual([
      "bridge-east",
      "bridge-rainbow",
      "bridge-west",
    ]);
    const rainbow = byId.get("bridge-rainbow")!;
    const east = byId.get("bridge-east")!;
    const west = byId.get("bridge-west")!;
    expect(rainbow.openingHeight).toBeCloseTo(5.37, 6);
    expect(rainbow.deckCrownY).toBeCloseTo(6.03, 6);
    // The two 便桥 are the same flat deck, so they must measure the same.
    for (const flat of [east, west]) {
      expect(flat.openingHeight).toBeCloseTo(3.19, 6);
      expect(flat.deckCrownY).toBeCloseTo(3.85, 6);
    }
    expect(rainbow.openingWidth).toBeCloseTo(east.openingWidth, 6);
    expect(rainbow.openingHeight).toBeGreaterThan(east.openingHeight);
  });

  it("asks tall masts to come down and lets short ones through", () => {
    const rainbow = configs.find((config) => config.bridgeId === "bridge-rainbow")!;
    const east = configs.find((config) => config.bridgeId === "bridge-east")!;
    expect(needsMastLowering(boatPreset("caochuan").mastHeight, rainbow)).toBe(true);
    expect(needsMastLowering(boatPreset("caochuan").mastHeight, east)).toBe(true);
    expect(needsMastLowering(boatPreset("fishing").mastHeight, rainbow)).toBe(false);
    expect(needsMastLowering(boatPreset("fishing").mastHeight, east)).toBe(true);
    expect(needsMastLowering(boatPreset("pleasure").mastHeight, rainbow)).toBe(false);
    expect(needsMastLowering(boatPreset("pleasure").mastHeight, east)).toBe(true);
  });

  it("applies the safety margin to the passing height", () => {
    for (const config of configs) {
      expect(maxPassingHeight(config)).toBeCloseTo(Math.max(0, config.openingHeight - 0.35), 6);
      expect(maxPassingHeight(config)).toBeLessThan(config.openingHeight);
    }
    const narrow = { ...configs[0]!, openingHeight: 0.2 };
    expect(maxPassingHeight(narrow)).toBe(0);
    expect(needsMastLowering(0, { ...narrow, openingHeight: 0.1 })).toBe(true);
  });

  it("keeps the mast threshold exactly at the margin", () => {
    const config = configs.find((entry) => entry.bridgeId === "bridge-rainbow")!;
    expect(needsMastLowering(config.openingHeight - 0.35, config)).toBe(false);
    expect(needsMastLowering(config.openingHeight - 0.34, config)).toBe(true);
    expect(needsMastLowering(config.openingHeight, config)).toBe(true);
    expect(needsMastLowering(0, config)).toBe(false);
  });
});
