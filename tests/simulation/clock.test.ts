import { describe, it, expect } from "vitest";
import { CityClock, MINUTES_PER_DAY } from "../../src/simulation/clock";

describe("CityClock", () => {
  it("starts at day 0, hour 0, minute 0", () => {
    const c = new CityClock();
    const s = c.snapshot();
    expect(s.day).toBe(0);
    expect(s.hour).toBe(0);
    expect(s.minute).toBe(0);
    expect(s.totalMinutes).toBe(0);
  });

  it("advances time in proportion to real seconds and speed", () => {
    const c = new CityClock(1); // ×1 speed: 1 real second = 1 simulated minute
    c.advance(30); // 30s → 30 minutes
    expect(c.minuteOfDay).toBeCloseTo(30, 5);
    c.advance(90); // total 120s → 120 minutes → 2h
    expect(c.hour).toBe(2);
    expect(c.minute).toBe(0);
  });

  it("paused clock does not advance", () => {
    const c = new CityClock();
    c.advance(60);
    const before = c.totalMinutes;
    c.pause();
    c.advance(600);
    expect(c.totalMinutes).toBe(before);
  });

  it("resume allows time to flow again", () => {
    const c = new CityClock();
    c.pause();
    c.advance(60);
    expect(c.totalMinutes).toBe(0);
    c.resume();
    c.advance(60);
    expect(c.totalMinutes).toBeGreaterThan(0);
  });

  it("speed multiplier scales simulated time", () => {
    const c = new CityClock(4);
    c.advance(15); // 15s × 4 = 60 sim-minutes = 1 hour
    expect(c.hour).toBe(1);
  });

  it("speed 0 does not advance", () => {
    const c = new CityClock(0);
    c.advance(100);
    expect(c.totalMinutes).toBe(0);
  });

  it("day increments when crossing midnight", () => {
    const c = new CityClock(1);
    c.advance(MINUTES_PER_DAY - 1); // just under one day
    expect(c.day).toBe(0);
    c.advance(1); // cross midnight
    expect(c.day).toBe(1);
    expect(c.minuteOfDay).toBeCloseTo(0, 5);
    expect(c.hour).toBe(0);
    expect(c.minute).toBe(0);
  });

  it("day increments multiple times across long elapsed time", () => {
    const c = new CityClock(1);
    c.advance(MINUTES_PER_DAY * 3 + 30); // 3 days + 30 minutes
    expect(c.day).toBe(3);
    expect(c.hour).toBe(0);
    expect(c.minute).toBe(30);
  });

  it("snapshot reflects all state", () => {
    const c = new CityClock(2);
    c.advance(60); // 60s × 2 = 120 minutes = 2h
    const s = c.snapshot();
    expect(s.day).toBe(0);
    expect(s.hour).toBe(2);
    expect(s.minute).toBe(0);
    expect(s.speed).toBe(2);
    expect(s.paused).toBe(false);
    c.pause();
    expect(c.snapshot().paused).toBe(true);
    expect(c.snapshot().speed).toBe(0);
  });
});
