import { describe, expect, it, vi } from "vitest";
import { SpatialOneShotBank } from "../../src/audio/spatial-audio-runtime";

vi.stubGlobal("window", {
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
});
vi.stubGlobal("document", { baseURI: "http://localhost/" });

const fakeBuffer = { duration: 10 } as AudioBuffer;
const loader = {
  load: (_url: string, onLoad: (buffer: AudioBuffer) => void) => onLoad(fakeBuffer),
} as unknown as import("three").AudioLoader;
const scene = { add: () => undefined } as unknown as import("three").Scene;
const listener = {} as import("three").AudioListener;

vi.mock("three", () => {
  class FakePositionalAudio {
    panner = { panningModel: "HRTF", distanceModel: "linear", maxDistance: 0, refDistance: 0, rolloffFactor: 0 };
    x = 0;
    y = 0;
    z = 0;
    position = {
      x: 0,
      y: 0,
      z: 0,
      set: (x: number, y: number, z: number) => {
        this.x = x;
        this.y = y;
        this.z = z;
      },
    };
    name = "";
    loop = false;
    volume = 0;
    buffer: AudioBuffer | null = null;
    sourceType = "audioBufferSource";
    isPlaying = false;
    hasPlaybackControl = true;
    onEnded = () => undefined;
    constructor(_listener: unknown) { void _listener; }
    setRefDistance(value: number) { this.panner.refDistance = value; }
    setRolloffFactor(value: number) { this.panner.rolloffFactor = value; }
    setMaxDistance(value: number) { this.panner.maxDistance = value; }
    setLoop(value: boolean) { this.loop = value; }
    setVolume(value: number) { this.volume = value; }
    setPlaybackRate(_value: number) { void _value; }
    setBuffer(buffer: AudioBuffer | null) { this.buffer = buffer; }
    getVolume() { return this.volume; }
    play() {
      if (!this.buffer) throw new Error("no buffer");
      this.isPlaying = true;
    }
    stop() { this.isPlaying = false; }
    disconnect() { return undefined; }
    removeFromParent() { return undefined; }
  }
  return { PositionalAudio: FakePositionalAudio };
});

const bank = (voices: number, bus: "city" | "events" = "city") => new SpatialOneShotBank(scene, listener, bus, {
  voices,
  refDistance: 6,
  maxDistance: 40,
  rolloff: 1,
});

describe("spatial one-shot bank saturation contract", () => {
  it("T15 plays an ordinary cue through a real HRTF voice", async () => {
    const b = bank(2);
    await b.preload(["amb-wooden-door"], loader);
    const result = b.play("amb-wooden-door", { position: [1, 2, 3], volume: 0.3, durationSeconds: 10, priority: 2 });
    expect(result.status).toBe("played");
    expect(result.bank).toBe("city");
    expect(result.token).toBeDefined();
    expect(b.diagnostics().busy).toBe(1);
    b.dispose();
  });

  it("T16 does not fall back to 2D when the pool is full", async () => {
    const b = bank(1);
    await b.preload(["amb-wooden-door"], loader);
    const first = b.play("amb-wooden-door", { position: [0, 0, 0], durationSeconds: 10, priority: 3 });
    expect(first.status).toBe("played");
    const second = b.play("amb-wooden-door", { position: [0, 0, 0], durationSeconds: 10, priority: 3 });
    expect(["queued", "pool-full"]).toContain(second.status);
    expect(second.status).not.toBe("unsupported");
    b.dispose();
  });

  it("T17 preempts a lower priority voice and never a higher one", async () => {
    const b = bank(1);
    await b.preload(["amb-wooden-door"], loader);
    b.play("amb-wooden-door", { position: [0, 0, 0], durationSeconds: 10, priority: 2 });
    const high = b.play("amb-wooden-door", { position: [1, 0, 0], durationSeconds: 10, priority: 3 });
    expect(high.status).toBe("played");
    expect(b.diagnostics().preempted).toBe(1);
    const equal = b.play("amb-wooden-door", { position: [2, 0, 0], durationSeconds: 10, priority: 3 });
    expect(equal.status).toBe("queued");
    expect(b.diagnostics().preempted).toBe(1);
    b.dispose();
  });

  it("T18 drops low-priority cues instead of queueing them", async () => {
    const b = bank(1);
    await b.preload(["amb-wooden-door"], loader);
    b.play("amb-wooden-door", { position: [0, 0, 0], durationSeconds: 10, priority: 3 });
    const low = b.play("amb-wooden-door", { position: [0, 0, 0], durationSeconds: 10, priority: 1 });
    expect(low.status).toBe("pool-full");
    expect(b.diagnostics().queued).toBe(0);
    expect(b.diagnostics().dropped).toBeGreaterThan(0);
    b.dispose();
  });

  it("T19 queues a not-ready medium cue and plays it after preload", async () => {
    const b = bank(2);
    const early = b.play("amb-horse-carriage", { position: [0, 0, 0], durationSeconds: 10, priority: 2 });
    expect(early.status).toBe("queued");
    await b.preload(["amb-horse-carriage"], loader);
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(b.diagnostics().busy).toBe(1);
    expect(b.diagnostics().queued).toBe(0);
    b.dispose();
  });

  it("T20 reports disposed and keeps voice tokens bounded", async () => {
    const b = bank(2);
    await b.preload(["amb-wooden-door"], loader);
    const result = b.play("amb-wooden-door", { position: [3, 0, 4], durationSeconds: 10, priority: 2 });
    expect(result.token).toBeDefined();
    expect(b.updateVoice(result.token!, [5, 0, 6])).toBe(true);
    expect(b.diagnostics().active[0].position).toEqual([5, 0, 6]);
    expect(b.stopVoice(result.token!)).toBe(true);
    expect(b.diagnostics().busy).toBe(0);
    b.dispose();
    expect(b.play("amb-wooden-door", { position: [0, 0, 0], priority: 2 }).status).toBe("disposed");
  });
});
