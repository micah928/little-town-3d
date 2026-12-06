import type { WebGLRenderer } from "three";

/** Rolling frame-timing window, big enough for a ~15 s sample at 60 fps. */
const CAPACITY = 900;

export interface FrameStatsSnapshot {
  frames: number;
  windowSeconds: number;
  fps: number;
  frameMsAvg: number;
  frameMsP95: number;
  frameMsMax: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  gpu: string;
  heapMb: number | null;
}

interface MemoryPerformance extends Performance {
  memory?: { usedJSHeapSize: number };
}

/**
 * Frame cost recorded by a single useFrame probe. The simulation and the
 * renderer never read it; only the performance panel and the dev console do.
 */
class FrameStats {
  private readonly frameMs = new Float32Array(CAPACITY);
  private cursor = 0;
  private filled = 0;
  private drawCalls = 0;
  private triangles = 0;
  private geometries = 0;
  private textures = 0;
  private programs = 0;
  private gpu = "";

  sample(deltaMs: number, gl: WebGLRenderer): void {
    if (!Number.isFinite(deltaMs) || deltaMs <= 0) return;
    // A backgrounded tab reports multi-second deltas; cap them so one stall
    // cannot poison the percentile.
    const frame = Math.min(deltaMs, 1000);
    this.frameMs[this.cursor] = frame;
    this.cursor = (this.cursor + 1) % CAPACITY;
    this.filled = Math.min(this.filled + 1, CAPACITY);

    const info = gl.info;
    this.drawCalls = info.render.calls;
    this.triangles = info.render.triangles;
    this.geometries = info.memory.geometries;
    this.textures = info.memory.textures;
    this.programs = info.programs?.length ?? 0;
    if (!this.gpu) this.gpu = describeGpu(gl);
  }

  reset(): void {
    this.cursor = 0;
    this.filled = 0;
  }

  summary(): FrameStatsSnapshot {
    const frames = this.filled;
    const values = count(this.frameMs, frames);
    let total = 0;
    for (const value of values) total += value;
    values.sort((a, b) => a - b);
    const p95 = values.length === 0 ? 0 : values[Math.min(values.length - 1, Math.floor(values.length * 0.95))];
    const memory = (performance as MemoryPerformance).memory;
    // The window is defined by the retained samples, so its duration must come
    // from them too: accumulating since reset would dilute fps once it wraps.
    const windowSeconds = total / 1000;
    return {
      frames,
      windowSeconds: round(windowSeconds, 2),
      fps: windowSeconds > 0 ? round(frames / windowSeconds, 1) : 0,
      frameMsAvg: frames > 0 ? round(total / frames, 2) : 0,
      frameMsP95: round(p95, 2),
      frameMsMax: values.length === 0 ? 0 : round(values[values.length - 1], 2),
      drawCalls: this.drawCalls,
      triangles: this.triangles,
      geometries: this.geometries,
      textures: this.textures,
      programs: this.programs,
      gpu: this.gpu,
      heapMb: memory ? round(memory.usedJSHeapSize / 1048576, 1) : null,
    };
  }
}

function count(source: Float32Array, length: number): number[] {
  // Ring buffer: the oldest sample sits at the cursor once the window is full.
  const out: number[] = [];
  if (length < CAPACITY) {
    for (let i = 0; i < length; i += 1) out.push(source[i]);
    return out;
  }
  for (let i = 0; i < CAPACITY; i += 1) out.push(source[(i + length) % CAPACITY]);
  return out;
}

function describeGpu(gl: WebGLRenderer): string {
  const context = gl.getContext();
  const debug = context.getExtension("WEBGL_debug_renderer_info");
  if (!debug) return "unknown";
  const renderer = context.getParameter(debug.UNMASKED_RENDERER_WEBGL);
  return typeof renderer === "string" ? renderer : "unknown";
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export const frameStats = new FrameStats();
