/**
 * Festival atmosphere, planned as plain numbers.
 *
 * The calendar owns dates, the event manager owns venues and the presentation
 * controller owns the profile. This planner only turns an active profile into
 * anchors on the real town: door panels on real entrances, lanterns on the real
 * river centreline, fireworks over the real venue. The renderer owns geometry.
 */
import type { TownWorld } from "../../world/types";
import type { FestivalPresentationState, FestivalDecorationKind } from "../../simulation/events/festival-presentation";
import { planFestivalArea, type FestivalBankAnchor } from "../../simulation/events/festival-area";
import { venueCentre } from "./venue-centre";
import type { WorldPoint3 } from "../../world/coordinates";

export interface AtmospherePose {
  x: number;
  z: number;
  rotation: number;
  scale: number;
  variant: number;
}

export interface RiverLanternSeed {
  /** Normalised position along the real river centreline. */
  t: number;
  /** Fraction of the half-width from the centreline, positive = one bank. */
  lateral: number;
  phase: number;
  scale: number;
  variant: number;
  /** Metres per minute along the centreline. */
  drift: number;
}

export interface SkyLanternSeed {
  x: number;
  z: number;
  baseY: number;
  delay: number;
  rise: number;
  driftX: number;
  driftZ: number;
  scale: number;
  variant: number;
}

export type FireworkShape = "peony" | "chrysanthemum" | "willow" | "ring" | "double" | "stars";

export const FIREWORK_SHAPES: readonly FireworkShape[] = ["peony", "chrysanthemum", "willow", "ring", "double", "stars"];

export interface FireworkSeed {
  x: number;
  y: number;
  z: number;
  delay: number;
  radius: number;
  variant: number;
  /** Six shell families, cycling across a display. */
  shape: FireworkShape;
  /** Metadata for QA: near, middle or far bank firing point. */
  band: "near" | "middle" | "far";
  /** Mirrored glow position on the river centreline, not the firing bank. */
  reflectionX?: number;
  reflectionZ?: number;
}

export interface FirecrackerSeed {
  x: number;
  z: number;
  delay: number;
  variant: number;
}

export interface FestivalLightingMix {
  nightBoost: number;
  lanternDensity: number;
  moonPriority: number;
  windowLights: boolean;
}

export interface FestivalAtmospherePlan {
  active: readonly string[];
  doorPapers: AtmospherePose[];
  riverLanterns: RiverLanternSeed[];
  skyLanterns: SkyLanternSeed[];
  fireworks: FireworkSeed[];
  firecrackers: FirecrackerSeed[];
  chrysanthemums: AtmospherePose[];
  moonTables: AtmospherePose[];
  willows: AtmospherePose[];
  lighting: FestivalLightingMix;
}

export interface AtmosphereEventInput {
  definitionId: string;
  venueId: string;
  status: string;
}

export interface AtmosphereWeatherInput {
  type: string;
  windStrength: number;
}

const DOOR_PAPER_LIMIT = 96;
const RIVER_LANTERN_LIMIT = 120;
const SKY_LANTERN_LIMIT = 24;
const FIREWORK_LIMIT = 12;
const FIRECRACKER_LIMIT = 60;
const CHRYSANTHEMUM_LIMIT = 48;
const MOON_TABLE_LIMIT = 8;
const WILLOW_LIMIT = 64;
const VENUE_RADIUS = 58;
const LIVE = new Set(["active", "peak"]);

function hash01(value: number): number {
  const x = Math.sin(value * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function has(kind: FestivalDecorationKind, state: FestivalPresentationState): boolean {
  return state.profile.decorations.includes(kind);
}

function isNight(minuteOfDay: number): boolean {
  return minuteOfDay >= 17 * 60 || minuteOfDay < 5 * 60;
}

function isRainOrSnow(type: string): boolean {
  return type === "light-rain" || type === "moderate-rain" || type === "heavy-rain" || type === "snow";
}

function fireworkMinute(state: FestivalPresentationState, minuteOfDay: number): boolean {
  const window = state.profile.fireworks;
  if (!window) return false;
  const start = ((window.startMinute % 1440) + 1440) % 1440;
  const end = ((window.endMinute % 1440) + 1440) % 1440;
  if (start === end) return true;
  return start < end
    ? minuteOfDay >= start && minuteOfDay < end
    : minuteOfDay >= start || minuteOfDay < end;
}

function fireworkAnchors(area: ReturnType<typeof planFestivalArea>, fallback: { x: number; z: number }): FestivalBankAnchor[] {
  if (area) return [area.north, area.south].filter((anchor): anchor is FestivalBankAnchor => anchor !== null);
  return [{ roadId: "", point: fallback, bank: "north" }];
}

/** Closest point on the river centreline, used for a physically placed reflection. */
function nearestRiverPoint(world: TownWorld, x: number, z: number): { x: number; z: number } | null {
  const centerline = world.river?.centerline;
  if (!centerline || centerline.length < 2) return null;
  let best: { x: number; z: number } | null = null;
  let bestDistance = Infinity;
  for (let index = 0; index < centerline.length - 1; index += 1) {
    const a = centerline[index];
    const b = centerline[index + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const length = dx * dx + dz * dz;
    if (length <= 0) continue;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / length));
    const px = a.x + dx * t;
    const pz = a.z + dz * t;
    const distance = (px - x) * (px - x) + (pz - z) * (pz - z);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = { x: px, z: pz };
    }
  }
  return best;
}

/** The venue the event manager actually granted for this festival window. */
function venueFor(
  state: FestivalPresentationState,
  events: readonly AtmosphereEventInput[],
  world: TownWorld,
  water: readonly WorldPoint3[] | null,
): { x: number; z: number } | null {
  const event = events.find(
    (candidate) => candidate.definitionId === "festival:" + state.festivalId && LIVE.has(candidate.status),
  );
  if (event) {
    if (event.venueId === "water:race-course" && water && water.length > 0) {
      const middle = water[Math.floor(water.length / 2)];
      return { x: middle.x, z: middle.z };
    }
    const centre = venueCentre(world, event.venueId);
    if (centre) return centre;
  }
  return null;
}

function buildingCandidates(world: TownWorld, centre: { x: number; z: number }) {
  return world.buildings
    .filter((building) => building.entrance && Math.hypot(building.position.x - centre.x, building.position.z - centre.z) <= VENUE_RADIUS)
    .slice()
    .sort((a, b) => {
      const da = Math.hypot(a.position.x - centre.x, a.position.z - centre.z);
      const db = Math.hypot(b.position.x - centre.x, b.position.z - centre.z);
      return da - db || a.id.localeCompare(b.id);
    });
}

function buildDoorPapers(world: TownWorld, centre: { x: number; z: number }, out: AtmospherePose[]): void {
  let variant = 0;
  for (const building of buildingCandidates(world, centre)) {
    if (out.length + 2 > DOOR_PAPER_LIMIT) break;
    const entrance = building.entrance;
    const dx = entrance.x - building.position.x;
    const dz = entrance.z - building.position.z;
    const length = Math.hypot(dx, dz) || 1;
    const normalX = dx / length;
    const normalZ = dz / length;
    const tangentX = normalZ;
    const tangentZ = -normalX;
    const rotation = Math.atan2(normalX, normalZ);
    for (const side of [-1, 1]) {
      out.push({
        x: entrance.x + normalX * 0.14 + tangentX * side * 0.24,
        z: entrance.z + normalZ * 0.14 + tangentZ * side * 0.24,
        rotation,
        scale: 1,
        variant: variant % 3,
      });
    }
    variant += 1;
  }
}

function buildWillows(world: TownWorld, centre: { x: number; z: number }, out: AtmospherePose[]): void {
  let variant = 0;
  for (const building of buildingCandidates(world, centre)) {
    if (out.length >= WILLOW_LIMIT) break;
    const entrance = building.entrance;
    const dx = entrance.x - building.position.x;
    const dz = entrance.z - building.position.z;
    const length = Math.hypot(dx, dz) || 1;
    const normalX = dx / length;
    const normalZ = dz / length;
    const tangentX = normalZ;
    const tangentZ = -normalX;
    out.push({
      x: entrance.x + normalX * 0.14 + tangentX * 0.38,
      z: entrance.z + normalZ * 0.14 + tangentZ * 0.38,
      rotation: Math.atan2(normalX, normalZ),
      scale: 1,
      variant: variant % 3,
    });
    variant += 1;
  }
}

/** A deterministic ring of seated tables, flowers or firecracker sparks. */
function ring(
  centre: { x: number; z: number },
  count: number,
  minRadius: number,
  maxRadius: number,
  seed: number,
): AtmospherePose[] {
  const poses: AtmospherePose[] = [];
  for (let index = 0; index < count; index += 1) {
    const angle = (index / Math.max(1, count)) * Math.PI * 2 + hash01(seed + index) * 0.24;
    const radius = minRadius + (maxRadius - minRadius) * hash01(seed + index * 7.3);
    poses.push({
      x: centre.x + Math.cos(angle) * radius,
      z: centre.z + Math.sin(angle) * radius,
      rotation: angle + Math.PI / 2,
      scale: 0.8 + hash01(seed + index * 3.1) * 0.35,
      variant: index % 3,
    });
  }
  return poses;
}

function riverLanternSeeds(world: TownWorld, seed: number): RiverLanternSeed[] {
  const river = world.river;
  if (!river || river.centerline.length < 2) return [];
  const seeds: RiverLanternSeed[] = [];
  const bridges = world.bridges ?? [];
  const docks = world.docks ?? [];
  for (let index = 0; index < RIVER_LANTERN_LIMIT; index += 1) {
    const t = (index + 0.5) / RIVER_LANTERN_LIMIT;
    const point = pointOnPolyline(river.centerline, t);
    if (!point) continue;
    const bridgeBlocked = bridges.some(
      (bridge) => Math.hypot(point.x - bridge.center.x, point.z - bridge.center.z) < bridge.span * 0.5 + 1.5,
    );
    if (bridgeBlocked) continue;
    const dockBlocked = docks.some(
      (dock) => Math.hypot(point.x - dock.position.x, point.z - dock.position.z) < 2.8,
    );
    if (dockBlocked) continue;
    const side = index % 2 === 0 ? 1 : -1;
    seeds.push({
      t,
      lateral: side * (0.42 + hash01(seed + index) * 0.22),
      phase: hash01(seed + index * 5.7) * Math.PI * 2,
      scale: 0.78 + hash01(seed + index * 9.1) * 0.45,
      variant: index % 3,
      drift: 0.55 + hash01(seed + index * 2.9) * 0.35,
    });
  }
  return seeds;
}

export function pointOnPolyline(
  points: readonly { x: number; z: number }[],
  t: number,
): { x: number; z: number; heading: number } | null {
  if (points.length < 2) return null;
  const segments: number[] = [];
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    const length = Math.hypot(points[index].x - points[index - 1].x, points[index].z - points[index - 1].z);
    segments.push(length);
    total += length;
  }
  if (total < 0.001) return null;
  let distance = (((t % 1) + 1) % 1) * total;
  for (let index = 0; index < segments.length; index += 1) {
    const length = segments[index];
    if (distance <= length || index === segments.length - 1) {
      const a = points[index];
      const b = points[index + 1];
      const k = Math.max(0, Math.min(1, distance / Math.max(0.001, length)));
      return {
        x: a.x + (b.x - a.x) * k,
        z: a.z + (b.z - a.z) * k,
        heading: Math.atan2(b.x - a.x, b.z - a.z),
      };
    }
    distance -= length;
  }
  return null;
}

export function planFestivalAtmosphere(input: {
  states: readonly FestivalPresentationState[];
  events: readonly AtmosphereEventInput[];
  world: TownWorld;
  water?: readonly WorldPoint3[] | null;
  minuteOfDay: number;
  weather?: AtmosphereWeatherInput | null;
  iceCoverage?: number;
}): FestivalAtmospherePlan {
  const active = input.states
    .filter((state) => state.phase === "active")
    .slice()
    .sort((a, b) => b.profile.priority - a.profile.priority);
  const plan: FestivalAtmospherePlan = {
    active: active.map((state) => state.festivalId),
    doorPapers: [],
    riverLanterns: [],
    skyLanterns: [],
    fireworks: [],
    firecrackers: [],
    chrysanthemums: [],
    moonTables: [],
    willows: [],
    lighting: { nightBoost: 1, lanternDensity: 1, moonPriority: 0, windowLights: false },
  };
  if (active.length === 0) return plan;

  for (const state of active) {
    plan.lighting = {
      nightBoost: Math.max(plan.lighting.nightBoost, state.profile.lighting.nightBoost),
      lanternDensity: Math.max(plan.lighting.lanternDensity, state.profile.lighting.lanternDensity),
      moonPriority: Math.max(plan.lighting.moonPriority, state.profile.lighting.moonPriority),
      windowLights: plan.lighting.windowLights || state.profile.lighting.windowLights,
    };
  }

  const weather = input.weather ?? null;
  const stormy = weather ? isRainOrSnow(weather.type) : false;
  const windy = weather ? weather.windStrength > 4.5 : false;
  const night = isNight(input.minuteOfDay);
  const icy = (input.iceCoverage ?? 0) > 0.72;
  const area = planFestivalArea(input.world);
  let seed = 17;
  for (const state of active) {
    seed += 31;
    const centre = venueFor(state, input.events, input.world, input.water ?? null);
    if (!centre) continue;

    if (has("peach-wood", state) || has("door-god", state)) {
      buildDoorPapers(input.world, centre, plan.doorPapers);
    }

    if (night && has("river-lantern", state) && !stormy && !icy && plan.riverLanterns.length === 0) {
      plan.riverLanterns = riverLanternSeeds(input.world, seed);
    }

    if (night && has("sky-lantern", state) && !stormy && !windy) {
      const count = Math.min(SKY_LANTERN_LIMIT, 20 + Math.floor(hash01(seed + 4) * 5));
      for (let index = 0; index < count; index += 1) {
        const angle = hash01(seed + index * 4.7) * Math.PI * 2;
        const radius = 18 + hash01(seed + index * 8.3) * 54;
        plan.skyLanterns.push({
          x: centre.x + Math.cos(angle) * radius,
          z: centre.z + Math.sin(angle) * radius,
          baseY: 3.2 + hash01(seed + index * 2.1) * 5.5,
          delay: hash01(seed + index * 6.9) * 9,
          rise: 0.34 + hash01(seed + index * 3.3) * 0.28,
          driftX: (hash01(seed + index * 5.1) - 0.5) * 0.7,
          driftZ: (hash01(seed + index * 9.7) - 0.5) * 0.7,
          scale: 0.8 + hash01(seed + index * 1.7) * 0.4,
          variant: index % 3,
        });
      }
    }

    if (night && has("firecracker", state) && !stormy) {
      const poses = ring(centre, FIRECRACKER_LIMIT, 6, 24, seed + 10);
      for (const pose of poses) {
        plan.firecrackers.push({ x: pose.x, z: pose.z, delay: hash01(seed + pose.x * 3.1 + pose.z) * 2.4, variant: pose.variant });
      }
    }

    if (has("firework", state) && fireworkMinute(state, input.minuteOfDay) && !stormy) {
      const anchors = fireworkAnchors(area, centre);
      const count = Math.min(FIREWORK_LIMIT, state.profile.fireworks?.bursts ?? 3);
      for (let index = 0; index < count; index += 1) {
        const anchor = anchors[index % anchors.length];
        const side = index % 2 === 0 ? -1 : 1;
        const band = (index % 3) as 0 | 1 | 2;
        const away = anchor.bank === "north" ? -1 : 1;
        // Firing points sit on the bank, not over the bridge deck or the
        // navigation channel: away from the water and spread near/mid/far.
        const x = anchor.point.x + side * (10 + band * 13 + (index % 2) * 4);
        const z = anchor.point.z + away * (4.5 + band * 4.2);
        const reflection = nearestRiverPoint(input.world, x, z) ?? area?.bridgeCenter ?? { x, z };
        plan.fireworks.push({
          x,
          y: 43 + (index % 4) * 4.6,
          z,
          delay: index * 2.4,
          radius: 26 + (index % 4) * 3.6,
          variant: index % 3,
          shape: FIREWORK_SHAPES[index % FIREWORK_SHAPES.length],
          band: band === 0 ? "near" : band === 1 ? "middle" : "far",
          reflectionX: reflection.x,
          reflectionZ: reflection.z,
        });
      }
    }

    if (has("willow-branch", state)) {
      buildWillows(input.world, centre, plan.willows);
    }

    if (has("chrysanthemum", state)) {
      plan.chrysanthemums.push(...ring(centre, CHRYSANTHEMUM_LIMIT, 7, 26, seed + 40));
    }

    if (night && has("moon-viewing-table", state)) {
      plan.moonTables.push(...ring(centre, MOON_TABLE_LIMIT, 5, 18, seed + 70));
    }
  }

  plan.doorPapers = plan.doorPapers.slice(0, DOOR_PAPER_LIMIT);
  plan.skyLanterns = plan.skyLanterns.slice(0, SKY_LANTERN_LIMIT);
  plan.fireworks = plan.fireworks.slice(0, FIREWORK_LIMIT);
  plan.firecrackers = plan.firecrackers.slice(0, FIRECRACKER_LIMIT);
  plan.chrysanthemums = plan.chrysanthemums.slice(0, CHRYSANTHEMUM_LIMIT);
  plan.moonTables = plan.moonTables.slice(0, MOON_TABLE_LIMIT);
  plan.willows = plan.willows.slice(0, WILLOW_LIMIT);
  return plan;
}