import { beforeEach, describe, expect, it } from "vitest";
import { frameStats } from "../../src/render/perf/frame-stats";

interface FakeRenderer {
  info: {
    render: { calls: number; triangles: number };
    memory: { geometries: number; textures: number };
    programs: unknown[];
  };
  getContext(): { getExtension(name: string): null; getParameter(value: number): string };
}

function fakeRenderer(calls = 42, triangles = 1234): FakeRenderer {
  return {
    info: {
      render: { calls, triangles },
      memory: { geometries: 12, textures: 3 },
      programs: [{}, {}],
    },
    getContext: () => ({ getExtension: () => null, getParameter: () => "fake" }),
  };
}

function sampleFrames(count: number, ms: number, renderer = fakeRenderer()): void {
  for (let i = 0; i < count; i += 1) frameStats.sample(ms, renderer as never);
}

describe("frameStats", () => {
  beforeEach(() => {
    frameStats.reset();
  });

  it("reports fps, average and percentiles over the sampled window", () => {
    sampleFrames(59, 1000 / 60);
    sampleFrames(1, 100);
    const summary = frameStats.summary();
    expect(summary.frames).toBe(60);
    expect(summary.frameMsMax).toBe(100);
    expect(summary.frameMsAvg).toBeCloseTo(18.3, 0);
    expect(summary.fps).toBeGreaterThan(40);
    expect(summary.fps).toBeLessThan(60);
    expect(summary.frameMsP95).toBeGreaterThanOrEqual(16.6);
  });

  it("keeps only the newest 900 frames and ignores non-positive deltas", () => {
    const renderer = fakeRenderer(87, 169360);
    sampleFrames(950, 10, renderer);
    frameStats.sample(0, renderer as never);
    frameStats.sample(-5, renderer as never);
    frameStats.sample(Number.NaN, renderer as never);
    const summary = frameStats.summary();
    expect(summary.frames).toBe(900);
    expect(summary.windowSeconds).toBeCloseTo(9, 5);
    expect(summary.fps).toBeCloseTo(100, 1);
    expect(summary.drawCalls).toBe(87);
    expect(summary.triangles).toBe(169360);
    expect(summary.programs).toBe(2);
  });

  it("clamps a single stalled frame to one second and reports one second per frame", () => {
    sampleFrames(4, 5000, fakeRenderer(5, 6));
    const summary = frameStats.summary();
    expect(summary.frames).toBe(4);
    expect(summary.frameMsMax).toBe(1000);
    expect(summary.windowSeconds).toBe(4);
    expect(summary.fps).toBe(1);
    expect(summary.gpu).toBe("unknown");
  });

  it("starts empty after reset", () => {
    sampleFrames(3, 16);
    frameStats.reset();
    const summary = frameStats.summary();
    expect(summary.frames).toBe(0);
    expect(summary.fps).toBe(0);
    expect(summary.frameMsAvg).toBe(0);
  });
});
