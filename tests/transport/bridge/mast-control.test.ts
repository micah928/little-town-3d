import { describe, expect, it } from "vitest";
import { boatPreset } from "../../../src/world/boats/boat-presets";
import { generateTown } from "../../../src/world/generation";
import { bridgeClearanceConfig } from "../../../src/simulation/bridge-navigation/bridge-clearance";
import { MastController } from "../../../src/simulation/bridge-navigation/mast-control";

const town = generateTown({
  config: { seed: "little-town-001", width: 240, depth: 200, stylePreset: "northern-song-bianjing" },
});
const bridges = town.bridges!;
const river = town.river!;

const caochuan = boatPreset("caochuan");
const rainbow = bridgeClearanceConfig(bridges.find((bridge) => bridge.id === "bridge-rainbow")!, river);

describe("mast controller", () => {
  it("starts raised at full height", () => {
    const mast = new MastController(caochuan);
    expect(mast.status().state).toBe("raised");
    expect(mast.status().extension).toBe(1);
    expect(mast.status().height).toBeCloseTo(caochuan.mastHeight, 6);
    expect(mast.isBusy).toBe(false);
    expect(mast.isDown).toBe(false);
  });

  it("lowers over the preset number of seconds", () => {
    const mast = new MastController(caochuan);
    mast.request(false);
    expect(mast.status().state).toBe("lowering");
    mast.advance(20);
    expect(mast.status().extension).toBeCloseTo(0.5, 3);
    expect(mast.status().height).toBeCloseTo(caochuan.mastHeight * 0.5, 3);
    expect(mast.isBusy).toBe(true);
    expect(mast.isDown).toBe(false);
    mast.advance(20);
    expect(mast.status().state).toBe("lowered");
    expect(mast.status().extension).toBe(0);
    expect(mast.status().height).toBe(0);
    expect(mast.isDown).toBe(true);
    expect(mast.isBusy).toBe(false);
  });

  it("counts as down just before it settles", () => {
    const mast = new MastController(caochuan);
    mast.request(false);
    mast.advance(caochuan.loweringSeconds - 0.1);
    expect(mast.status().extension).toBeLessThanOrEqual(0.02);
    expect(mast.status().state).toBe("lowering");
    expect(mast.isDown).toBe(true);
  });

  it("raises again on request", () => {
    const mast = new MastController(caochuan);
    mast.request(false);
    mast.advance(caochuan.loweringSeconds);
    mast.request(true);
    expect(mast.status().state).toBe("raising");
    mast.advance(caochuan.raisingSeconds / 2);
    expect(mast.status().extension).toBeCloseTo(0.5, 3);
    mast.advance(caochuan.raisingSeconds);
    expect(mast.status().state).toBe("raised");
    expect(mast.status().extension).toBe(1);
    expect(mast.isDown).toBe(false);
  });

  it("ignores redundant requests", () => {
    const mast = new MastController(caochuan);
    mast.request(true);
    expect(mast.status().state).toBe("raised");
    mast.request(false);
    mast.request(false);
    expect(mast.status().state).toBe("lowering");
    mast.advance(10);
    const extension = mast.status().extension;
    mast.request(false);
    expect(mast.status().extension).toBe(extension);
  });

  it("does not move on a zero or negative step", () => {
    const mast = new MastController(caochuan);
    mast.request(false);
    mast.advance(0);
    expect(mast.status().extension).toBe(1);
    mast.advance(-5);
    expect(mast.status().extension).toBe(1);
  });

  it("clamps at both ends", () => {
    const mast = new MastController(caochuan);
    mast.request(false);
    mast.advance(999);
    expect(mast.status().extension).toBe(0);
    mast.request(true);
    mast.advance(999);
    expect(mast.status().extension).toBe(1);
    expect(mast.status().state).toBe("raised");
  });

  it("fits under an arch only when the lowered mast clears it", () => {
    const mast = new MastController(caochuan);
    expect(mast.fitsUnder(rainbow)).toBe(false);
    mast.request(false);
    mast.advance(caochuan.loweringSeconds / 2);
    expect(mast.status().height).toBeGreaterThan(rainbow.openingHeight);
    expect(mast.fitsUnder(rainbow)).toBe(false);
    mast.advance(caochuan.loweringSeconds);
    expect(mast.fitsUnder(rainbow)).toBe(true);
    expect(mast.fitsUnder({ ...rainbow, openingHeight: 0.2 }), "margin matters").toBe(false);
  });

  it("follows the boat preset timings", () => {
    const fishing = new MastController(boatPreset("fishing"));
    fishing.request(false);
    fishing.advance(14);
    expect(fishing.status().state).toBe("lowered");
    fishing.request(true);
    fishing.advance(16);
    expect(fishing.status().state).toBe("raised");
  });
});
