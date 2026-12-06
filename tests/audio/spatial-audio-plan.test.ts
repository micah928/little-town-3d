import { describe, expect, it } from "vitest";
import {
  boatCueTransition,
  doorCueTransition,
  FireworkCueScheduler,
  fireworkSpatialCue,
  footstepCue,
  footstepInterval,
  footstepStep,
  pickFootstepTarget,
  pickVendorPoint,
  VehiclePassageTracker,
} from "../../src/audio/spatial-audio-plan";

const walker = (id: string, x: number, z: number, walking = true, velocity = 1.1, animationPhase = 0) => ({
  residentId: id,
  walking,
  velocity,
  animationPhase,
  position: { x, y: 0, z },
});

describe("spatial audio plan", () => {
  it("chooses the nearest walking pedestrian and ignores standers", () => {
    const target = pickFootstepTarget([
      walker("far", 10, 0),
      walker("still", 1, 0, false),
      walker("near", 3, 4, true, 1.1, Math.PI * 2.5),
    ], { x: 0, z: 0 });
    expect(target?.id).toBe("near");
    expect(target?.position).toEqual([3, 1.05, 4]);
    expect(target?.step).toBe(2);
    expect(target?.distance).toBeCloseTo(5, 5);
    expect(pickFootstepTarget([walker("far", 30, 0)], { x: 0, z: 0 })).toBeNull();
  });

  it("derives one footfall per half stride from the real animation phase", () => {
    expect(footstepStep(0)).toBe(0);
    expect(footstepStep(Math.PI - 0.001)).toBe(0);
    expect(footstepStep(Math.PI)).toBe(1);
    expect(footstepStep(Math.PI * 3.2)).toBe(3);
  });

  it("slows the cadence with distance and clamps it", () => {
    expect(footstepInterval(0)).toBeCloseTo(0.36, 5);
    expect(footstepInterval(20)).toBeCloseTo(0.6, 5);
    expect(footstepInterval(90)).toBe(0.72);
  });

  it("picks a vendor point only inside earshot", () => {
    expect(pickVendorPoint([{ x: 12, z: 0 }, { x: 2, z: 1 }], { x: 0, z: 0 })?.distance).toBeCloseTo(Math.hypot(2, 1), 5);
    expect(pickVendorPoint([{ x: 60, z: 0 }], { x: 0, z: 0 })).toBeNull();
  });

  it("places launch, burst and distant firework cues at the seed bank", () => {
    expect(fireworkSpatialCue({ x: 26, y: 51, z: -8 })).toEqual({
      launch: [26, 2.4, -8],
      burst: [26, 51, -8],
      distant: [26, 41.82, -8],
    });
  });

  it("cuts one short footstep per half stride instead of replaying the whole bed", () => {
    expect(footstepCue(0)).toEqual({ variant: "a", rate: 0.96, durationSeconds: 0.34, volume: 0.3 });
    expect(footstepCue(3)).toEqual({ variant: "b", rate: 1.04, durationSeconds: 0.34, volume: 0.3 });
  });

  it("fires one carriage cue per passage and re-arms after the cart leaves", () => {
    const tracker = new VehiclePassageTracker();
    expect(tracker.update("cart-1", 40, 1)).toBe(true);
    expect(tracker.update("cart-1", 30, 1)).toBe(false);
    expect(tracker.update("cart-1", 56, 1)).toBe(false);
    expect(tracker.update("cart-1", 40, 1)).toBe(true);
    expect(tracker.update("cart-1", 40, 0)).toBe(false);
    expect(tracker.update("cart-1", 40, 1)).toBe(true);
    tracker.retain(new Set());
    expect(tracker.update("cart-1", 40, 1)).toBe(true);
  });

  it("derives berthing, rope and cargo cues only from real state changes", () => {
    expect(boatCueTransition(undefined, "docking")).toEqual([]);
    expect(boatCueTransition("cruising", "docking")).toEqual(["berthing", "rope"]);
    expect(boatCueTransition("docking", "docking")).toEqual([]);
    expect(boatCueTransition("docking", "arrived")).toEqual([]);
    expect(boatCueTransition("arrived", "loading")).toEqual(["cargo"]);
    expect(boatCueTransition("loading", "unloading")).toEqual([]);
  });

  it("opens and closes a door only when a walker crosses the threshold", () => {
    expect(doorCueTransition(undefined, false, 1)).toBeNull();
    expect(doorCueTransition(true, false, 1)).toBe("open");
    expect(doorCueTransition(false, true, 1)).toBe("close");
    expect(doorCueTransition(true, false, 4)).toBeNull();
    expect(doorCueTransition(true, true, 1)).toBeNull();
  });

  it("coalesces a firework cluster into one salvo and keeps distant shells short", () => {
    const scheduler = new FireworkCueScheduler();
    expect(scheduler.plan("burst", 20, 0)?.durationSeconds).toBe(3);
    expect(scheduler.plan("burst", 20, 300)).toBeNull();
    expect(scheduler.plan("burst", 20, 600)?.kind).toBe("salvo");
    expect(scheduler.plan("launch", 20, 700)).toBeNull();
    expect(scheduler.plan("launch", 20, 2400)?.kind).toBe("launch");
    expect(scheduler.plan("burst", 120, 2600)?.kind).toBe("distant");
  });
});