import { describe, expect, it } from "vitest";
import { pendingRestore, useTownStore } from "../../src/render/store/useTownStore";
import { captureSimulationSave, type SimulationSave } from "../../src/simulation/runtime/simulation-save";

const SAVE: SimulationSave = {
  version: 2,
  seed: "save-restore-seed",
  stylePreset: "northern-song-bianjing",
  width: 240,
  depth: 200,
  targetPopulation: 1500,
  startMinuteOfDay: 390,
  totalMinutes: 390 + 3 * 1440 + 120,
  clock: {
    mode: "historical",
    timeZone: "bianjing",
    almanac: { anchor: { year: 1101, month: 2, day: 4 }, utcOffsetMinutes: 480 },
  },
};

describe("城市记忆的配方还原", () => {
  it("rebuilds the world from the save recipe and stashes the clock", () => {
    useTownStore.getState().restoreSave(SAVE);

    const state = useTownStore.getState();
    expect(state.config.seed).toBe("save-restore-seed");
    expect(state.config.width).toBe(240);
    expect(state.config.depth).toBe(200);
    expect(state.config.stylePreset).toBe("northern-song-bianjing");
    expect(state.config.population?.targetPopulation).toBe(1500);
    expect(state.world.seed).toBe("save-restore-seed");
    expect(pendingRestore.current).toEqual(SAVE);
  });

  it("captures the clock start so a replay lands on the same total minute", () => {
    const config = useTownStore.getState().config;
    const save = captureSimulationSave(config, 390, 390 + 2 * 1440);
    expect(save.startMinuteOfDay).toBe(390);
    expect(save.totalMinutes - save.startMinuteOfDay).toBe(2880);
  });
});
