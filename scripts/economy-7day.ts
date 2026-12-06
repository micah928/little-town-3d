import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DEFAULT_TOWN_CONFIG } from "../src/world/config";
import { generateTown } from "../src/world/generation";
import { initializeTownSimulation } from "../src/simulation/initialize-town-simulation";
import { MINUTES_PER_DAY } from "../src/simulation/clock/clock-types";

/**
 * Headless seven-day economy run over the current world. Replaces the browser
 * probe that produced docs/qa/stage-6-acceptance.md section 3, so the numbers
 * and the code that made them live in the same repository.
 */
const argMinutes = process.argv.find((arg) => arg.startsWith("--minutes="));
const totalMinutes = argMinutes ? Number(argMinutes.split("=")[1]) : MINUTES_PER_DAY * 7;
const outPath = process.argv.find((arg) => arg.startsWith("--out="))?.split("=")[1];

const town = generateTown({
  config: { ...DEFAULT_TOWN_CONFIG, seed: "little-town-001", stylePreset: "northern-song-bianjing" },
});
const sim = initializeTownSimulation(town, { startMinuteOfDay: 300 });
const opening = sim.economy.snapshot();

const days: Array<{
  day: number;
  minute: number;
  completed: number;
  failed: number;
  revenue: number;
  averageWalkMetres: number;
  elapsedMs: number;
}> = [];
const startedAt = Date.now();
let done = 0;
let day = 0;
while (done < totalMinutes) {
  const chunk = Math.min(MINUTES_PER_DAY, totalMinutes - done);
  const dayStarted = Date.now();
  for (let step = 0; step < chunk; step += 1) sim.engine.fastForward(1);
  done += chunk;
  day += 1;
  const summary = sim.economy.summary();
  days.push({
    day,
    minute: sim.engine.clock.totalMinutes,
    completed: summary.transactions.completed,
    failed: summary.transactions.failed,
    revenue: summary.transactions.revenue,
    averageWalkMetres: summary.demand.averageWalkMetres,
    elapsedMs: Date.now() - dayStarted,
  });
}

const final = sim.economy.snapshot();
const byTrade = new Map<string, { businesses: number; revenue: number; unitsSold: number; stockUnits: number }>();
for (const row of final.businesses) {
  const entry = byTrade.get(row.tradeLabel) ?? { businesses: 0, revenue: 0, unitsSold: 0, stockUnits: 0 };
  entry.businesses += 1;
  entry.revenue += row.revenue;
  entry.unitsSold += row.unitsSold;
  entry.stockUnits += row.stockUnits;
  byTrade.set(row.tradeLabel, entry);
}

const report = {
  generatedAt: new Date().toISOString(),
  seed: "little-town-001",
  stylePreset: "northern-song-bianjing",
  startMinuteOfDay: 300,
  totalMinutes,
  wallClockMs: Date.now() - startedAt,
  world: {
    buildings: town.buildings.length,
    shops: town.shops?.length ?? null,
    businesses: sim.world.businesses.length,
    households: sim.world.households.length,
    residents: sim.world.residents.length,
    employedResidents: sim.world.workplaces.reduce((sum, place) => sum + place.staffIds.length, 0),
  },
  validation: {
    navigation: sim.navigationValidation.valid,
    transport: sim.transportValidation.valid,
    ports: sim.transport.portValidation.valid,
  },
  opening: {
    businesses: opening.summary.businesses,
    stockUnits: opening.summary.stockUnits,
    stockValue: opening.summary.stockValue,
    moneySupply: opening.summary.moneySupply,
    households: opening.summary.households,
    inventories: opening.inventories.length,
  },
  days,
  final: final.summary,
  ledger: final.ledger,
  byTrade: Object.fromEntries([...byTrade.entries()].sort((a, b) => b[1].revenue - a[1].revenue)),
  businesses: final.businesses
    .map((row) => ({
      id: row.id,
      buildingId: row.buildingId,
      tradeLabel: row.tradeLabel,
      operatingState: row.operatingState,
      staff: row.staff,
      presentStaff: row.presentStaff,
      stockUnits: row.stockUnits,
      accountBalance: row.accountBalance,
      revenue: row.revenue,
      unitsSold: row.unitsSold,
    }))
    .sort((a, b) => b.revenue - a.revenue),
  inventoryRows: final.inventories.filter((row) => row.units > 0).length,
};

const lines = [
  `world: ${report.world.buildings} buildings / ${report.world.businesses} businesses / ${report.world.residents} residents / ${report.world.households} households`,
  `opening: stock ${report.opening.stockUnits} units ${report.opening.stockValue} wen, money ${report.opening.moneySupply} wen`,
  ...days.map((d) => `DAY ${d.day}: ${d.completed} sales / ${d.failed} failed / ${d.revenue} wen / walk ${d.averageWalkMetres}m  (${(d.elapsedMs / 1000).toFixed(2)}s)`),
  `final: attempts ${final.summary.transactions.attempts} completed ${final.summary.transactions.completed} failed ${final.summary.transactions.failed} unitsSold ${final.summary.transactions.unitsSold}`,
  `money: ${final.summary.moneySupply} wen (opening ${report.opening.moneySupply})`,
  ...Object.entries(report.byTrade).map(([trade, row]) => `  ${trade}: ${row.businesses} shops, ${row.revenue} wen, ${row.unitsSold} units`),
  `wall clock: ${(report.wallClockMs / 1000).toFixed(1)}s for ${totalMinutes} minutes`,
];
console.log(lines.join("\n"));

if (outPath) {
  const target = resolve(outPath);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(`report written: ${target}`);
}
