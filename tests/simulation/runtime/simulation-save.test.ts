import { describe, expect, it } from "vitest";
import { generateTown } from "../../../src/world/generation";
import { cityConfig } from "../../../src/world/city-scale";
import { initializeTownSimulation } from "../../../src/simulation/initialize-town-simulation";
import {
  captureSimulationSave,
  parseSimulationSave,
  replayMinutes,
  restoreSimulationSave,
  saveConfig,
  saveSignature,
} from "../../../src/simulation/runtime/simulation-save";

function residentSignature(residents: readonly { id: string; name: string; age: number; homeBuildingId: string; workplaceId?: string }[]): string {
  return residents
    .map((r) => [r.id, r.name, r.age, r.homeBuildingId, r.workplaceId ?? "-"].join("|"))
    .sort()
    .join(";");
}

describe("存档与恢复", () => {
  it("解析拒绝坏存档、接受合法存档", () => {
    expect(parseSimulationSave(null)).toBeNull();
    expect(parseSimulationSave({ version: 2, seed: "x", width: 1, depth: 1, startMinuteOfDay: 0, totalMinutes: 0 })).toBeNull();
    expect(parseSimulationSave({ version: 1, seed: "x", width: 0, depth: 1, startMinuteOfDay: 0, totalMinutes: 0 })).toBeNull();
    expect(parseSimulationSave({ version: 1, seed: "x", width: 1, depth: 1, startMinuteOfDay: 600, totalMinutes: 500 })).toBeNull();

    const save = captureSimulationSave(cityConfig("stage7"), 300, 540);
    const parsed = parseSimulationSave(JSON.parse(JSON.stringify(save)));
    expect(parsed).not.toBeNull();
    expect(saveSignature(parsed!)).toBe(saveSignature(save));
    expect(replayMinutes(parsed!)).toBe(240);
    expect(saveConfig(parsed!).population?.targetPopulation).toBe(1200);
  });

  it("拒绝超过两周的存档", () => {
    const save = captureSimulationSave(cityConfig("stage7"), 0, 1440 * 20);
    expect(parseSimulationSave(save)).toBeNull();
  });

  it("恢复后居民、职业、资金与库存全部一致", () => {
    const config = cityConfig("stage7");
    config.population = { ...config.population!, targetPopulation: 600 };
    const town = generateTown({ config });
    const original = initializeTownSimulation(town, { startMinuteOfDay: 5 * 60, targetResidents: 600 });
    for (let minute = 0; minute < 150; minute++) original.engine.fastForward(1);

    const save = captureSimulationSave(config, 5 * 60, original.engine.clock.totalMinutes);
    const restored = restoreSimulationSave(parseSimulationSave(JSON.parse(JSON.stringify(save)))!);

    expect(restored.replayedMinutes).toBe(150);
    expect(restored.simulation.world.residents.length).toBe(original.world.residents.length);
    expect(residentSignature(restored.simulation.world.residents)).toBe(residentSignature(original.world.residents));
    expect(restored.simulation.world.households.length).toBe(original.world.households.length);

    const before = original.engine.economySnapshot();
    const after = restored.simulation.engine.economySnapshot();
    expect(after?.summary.moneySupply).toBe(before?.summary.moneySupply);
    expect(after?.summary.transactions.completed).toBe(before?.summary.transactions.completed);
    expect(after?.inventories.map((row) => [row.id, row.units]).sort()).toEqual(
      before?.inventories.map((row) => [row.id, row.units]).sort(),
    );
    expect(after?.ledger.debit).toBe(after?.ledger.credit);

    const beforeCrowd = original.engine.snapshot().crowd;
    const afterCrowd = restored.simulation.engine.snapshot().crowd;
    expect(afterCrowd?.total).toBe(beforeCrowd?.total);
    expect(afterCrowd?.atWork).toBe(beforeCrowd?.atWork);
    expect(afterCrowd?.byActivity).toEqual(beforeCrowd?.byActivity);

    const beforeWalkers = original.engine.pedestrianTransforms().map((t) => t.position.x.toFixed(3) + "," + t.position.z.toFixed(3)).sort();
    const afterWalkers = restored.simulation.engine.pedestrianTransforms().map((t) => t.position.x.toFixed(3) + "," + t.position.z.toFixed(3)).sort();
    expect(afterWalkers).toEqual(beforeWalkers);
  }, 120000);
});
