import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { DEFAULT_TOWN_CONFIG } from "../src/world/config";
import { generateTown } from "../src/world/generation";
import { buildWalkNetwork } from "../src/world/navigation/walk-network-generator";
import { buildTransportNetwork } from "../src/world/transport/transport-network-generator";
import { buildWaterwayNetwork } from "../src/world/waterway/waterway-generator";
import { initializeTownSimulation } from "../src/simulation/initialize-town-simulation";

/**
 * Reproducible audit of the generated world: lot and block dimensions,
 * landmark compounds, riverfront frontage, network sizes and the economy the
 * world boots with. Feeds docs/stage-6.5/current-state-audit.md.
 *
 *   npx vite-node scripts/world-audit.ts --out=docs/stage-6.5/data/world-audit.json
 */
const outPath = process.argv.find((arg) => arg.startsWith("--out="))?.split("=")[1];

const town = generateTown({
  config: { ...DEFAULT_TOWN_CONFIG, seed: "little-town-001", stylePreset: "northern-song-bianjing" },
});

const rectOf = (poly: Array<{ x: number; z: number }>) => {
  const xs = poly.map((p) => p.x);
  const zs = poly.map((p) => p.z);
  return { w: Math.max(...xs) - Math.min(...xs), d: Math.max(...zs) - Math.min(...zs) };
};
const dist = (values: number[]) => {
  const s = [...values].sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))];
  return {
    min: +s[0].toFixed(2),
    p25: +q(0.25).toFixed(2),
    median: +q(0.5).toFixed(2),
    p75: +q(0.75).toFixed(2),
    max: +s[s.length - 1].toFixed(2),
  };
};

const blocks = town.blocks.map((b) => ({ id: b.id, zone: b.zone, ...rectOf(b.polygon), parcels: b.parcelIds.length }));
const parcels = town.parcels.map((p) => ({ id: p.id, zone: p.zone, area: p.area, ...rectOf(p.polygon), building: p.buildingId ?? null }));
const parcelById = new Map(town.parcels.map((p) => [p.id, p]));
const LANDMARK = new Set(["yamen", "temple", "school", "courtyard-mansion"]);

const landmarks = town.buildings
  .filter((b) => b.historical && LANDMARK.has(b.historical.archetype))
  .map((b) => {
    const parcel = parcelById.get(b.parcelId)!;
    const lot = rectOf(parcel.polygon);
    return {
      building: b.id,
      archetype: b.historical!.archetype,
      parcel: b.parcelId,
      block: b.blockId,
      lot: { w: +lot.w.toFixed(2), d: +lot.d.toFixed(2), area: +parcel.area.toFixed(1) },
      footprint: { w: +b.width.toFixed(2), d: +b.depth.toFixed(2), floors: b.floors, height: +b.height.toFixed(2) },
      lotCoverage: +(b.footprintArea / parcel.area).toFixed(3),
      parts: b.historical!.compound?.parts.length ?? 0,
      position: { x: +b.position.x.toFixed(2), z: +b.position.z.toFixed(2) },
    };
  });

const riverfront = town.buildings
  .filter((b) => b.historical?.riverfront)
  .map((b) => ({
    id: b.id,
    archetype: b.historical!.archetype,
    floors: b.floors,
    width: +b.width.toFixed(2),
    depth: +b.depth.toFixed(2),
    bridgehead: !!b.historical!.bridgehead,
    economyEnabled: b.historical!.economyEnabled !== false,
  }));

const walk = buildWalkNetwork(town);
const transport = buildTransportNetwork(town, walk);
const waterway = buildWaterwayNetwork(town);
const sim = initializeTownSimulation(town, { startMinuteOfDay: 300 });
const economy = sim.economy.snapshot();
const byKind: Record<string, number> = {};
for (const edge of walk.network.edges) byKind[edge.kind] = (byKind[edge.kind] ?? 0) + 1;
const entranceTypes: Record<string, number> = {};
for (const entrance of walk.entrances) entranceTypes[entrance.type] = (entranceTypes[entrance.type] ?? 0) + 1;

const report = {
  generatedFor: { seed: "little-town-001", stylePreset: "northern-song-bianjing" },
  counts: {
    blocks: town.blocks.length,
    parcels: town.parcels.length,
    buildings: town.buildings.length,
    greenSpaces: town.greenSpaces.length,
    props: town.props.length,
    shops: town.shops?.length ?? 0,
    docks: town.docks?.length ?? 0,
  },
  zones: town.parcels.reduce<Record<string, number>>((acc, p) => {
    acc[p.zone] = (acc[p.zone] ?? 0) + 1;
    return acc;
  }, {}),
  blockWidths: dist(blocks.map((b) => b.w)),
  blockDepths: dist(blocks.map((b) => b.d)),
  blockAreas: dist(blocks.map((b) => b.w * b.d)),
  parcelWidths: dist(parcels.map((p) => p.w)),
  parcelDepths: dist(parcels.map((p) => p.d)),
  parcelAreas: dist(parcels.map((p) => p.area)),
  landmarks,
  riverfront: { count: riverfront.length, items: riverfront },
  networks: {
    walk: { nodes: walk.network.nodes.length, edges: walk.network.edges.length, byKind, entrances: walk.entrances.length, entranceTypes },
    transport: { nodes: transport.network.nodes.length, edges: transport.network.edges.length, loadingZones: transport.network.loadingZones?.length ?? 0 },
    waterway: {
      nodes: waterway.network.nodes.length,
      edges: waterway.network.edges.length,
      slots: waterway.network.slots.length,
      bridgeApproaches: waterway.diagnostics.bridgeApproachCount,
    },
  },
  economy: { subjects: economy.businesses.length, shops: town.shops?.length ?? 0, operating: economy.businesses.filter((b) => b.operatingState === "open").length },
  river: town.river ? { width: town.river.width, bankWidth: town.river.bankWidth, depth: town.river.depth } : null,
  bridges: town.bridges?.map((b) => ({ id: b.id, center: b.center, span: b.span, navigationClearance: b.navigationClearance })),
};

if (outPath) {
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
}

console.log(
  JSON.stringify(
    {
      counts: report.counts,
      zones: report.zones,
      blockWidths: report.blockWidths,
      blockDepths: report.blockDepths,
      parcelDepths: report.parcelDepths,
      landmarks: report.landmarks.map((l) => `${l.building} ${l.archetype} lot ${l.lot.w}x${l.lot.d} footprint ${l.footprint.w}x${l.footprint.d} coverage ${l.lotCoverage} parts ${l.parts}`),
      riverfront: report.riverfront.items.map((r) => `${r.id} ${r.archetype} ${r.floors}F ${r.width}x${r.depth}${r.bridgehead ? " bridgehead" : ""}${r.economyEnabled ? "" : " scenic"}`),
      networks: report.networks,
      economy: report.economy,
      bridges: report.bridges,
    },
    null,
    1
  )
);
