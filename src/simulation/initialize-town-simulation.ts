import type { TownWorld } from "../world/types";
import { buildPopulationWorld, type PopulationConfig, type TownSimulationWorld } from "./population-world";
import { createSimulationContext, type SimulationContext } from "./simulation-context";
import { SimulationEngine } from "./runtime/simulation-engine";
import { SimulationRunner } from "./runtime/simulation-runner";
import { buildWalkNetwork } from "../world/navigation/walk-network-generator";
import { buildWalkGraph } from "../world/navigation/walk-network";
import { validateWalkNetwork, type WalkNetworkValidationResult } from "../world/navigation/walk-network-validator";
import type { NavigationAssets } from "../world/navigation/navigation-types";
import { buildLocationIndex } from "./navigation/location-index";
import { PedestrianSystem } from "./pedestrians/pedestrian-system";
import { TransportRuntime } from "./transport-runtime";
import { buildTransportNetwork } from "../world/transport/transport-network-generator";
import { validateTransportNetwork, type TransportValidationResult } from "../world/transport/transport-edge-validator";
import { EconomyRuntime } from "./economy/economy-runtime";
import { CityEventManager } from "./events/event-manager";
import { FestivalScheduler } from "./events/festival-scheduler";
import { createFestivalRegistry } from "./events/festival-events";
import { WATER_EVENT_VENUE_ID, planWaterEventZone, type WaterEventZone } from "./events/water-event-route";
import { planFestivalArea } from "./events/festival-area";
import { festivalMarketGoods } from "./events/festival-presentation";
import type { CityEvent, EventVenueKind } from "./events/event-types";
import { EventCrowd, type EventSpot } from "./events/event-crowd";
import { WaterEventDirector } from "./events/water-event-director";
import { buildVenueIndex } from "./venues/venue-capacity";
import { MarketStallSystem, type StallMerchant } from "./events/stall-system";
import { planStallLayout } from "./events/stall-layout";
import type { InventoryRecord } from "./economy/inventory/inventory-types";
import { StallTradeSystem } from "./events/stall-trade";
import { UrbanEcology } from "./ecology/urban-ecology";

export interface TownSimulation {
  town: TownWorld;
  world: TownSimulationWorld;
  context: SimulationContext;
  engine: SimulationEngine;
  runner: SimulationRunner;
  navigation: NavigationAssets;
  pedestrians: PedestrianSystem;
  transport: TransportRuntime;
  economy: EconomyRuntime;
  stalls: MarketStallSystem;
  stallTrade: StallTradeSystem;
  ecology: UrbanEcology;
  events: CityEventManager;
  festivals: FestivalScheduler;
  eventCrowd: EventCrowd;
  waterEvents: WaterEventDirector;
  /** The stretch of river the dragon boats would use, or null when none fits. */
  festivalWater: WaterEventZone | null;
  navigationValidation: WalkNetworkValidationResult;
  transportValidation: TransportValidationResult;
}

/**
 * Single entry point: town data in, running simulation out.
 * Deterministic — the same town seed and config yield the same residents.
 */
export function initializeTownSimulation(town: TownWorld, config: PopulationConfig = {}): TownSimulation {
  const world = buildPopulationWorld(town, config);
  const context = createSimulationContext(town, world);
  const engine = new SimulationEngine(context, {
    startMinuteOfDay: config.startMinuteOfDay,
    startTotalMinutes: config.startTotalMinutes,
    forcedWeather: config.forcedWeather,
    settings: config.clockSettings,
  });
  const runner = new SimulationRunner(engine);

  const navigation = buildWalkNetwork(town);
  const navigationValidation = validateWalkNetwork(navigation, town);
  const graph = buildWalkGraph(navigation.network);
  const locations = buildLocationIndex(town, navigation);
  const pedestrians = new PedestrianSystem({
    context,
    assets: navigation,
    graph,
    locations,
    doorSink: (request) => {
      if (typeof window === "undefined") return;
      window.dispatchEvent(new CustomEvent("lt-door-request", { detail: request }));
    },
  });
  engine.attachPedestrianSource(pedestrians);

  const transportAssets = buildTransportNetwork(town, navigation);
  const transportValidation = validateTransportNetwork(transportAssets, town);
  // Stage 6 owns demand now: shops order stock through purchase orders instead of
  // stage 5 conjuring cargo on a timer.
  const transport = new TransportRuntime(town, { ambientDemand: false }, transportAssets, undefined, pedestrians);
  engine.attachTransportSource(transport);

  const economy = new EconomyRuntime({ town, world, transport, pedestrians });
  engine.attachEconomySource(economy);

  // Temporary stalls stand in real street slots and sell stock that already sits
  // in a real shop's inventory. Nothing here creates goods, money or residents.
  const stalls = new MarketStallSystem({
    layoutFor: (venueId, count) =>
      planStallLayout({
        venueId,
        locations: context.locations,
        roads: town.roads,
        greenSpaces: town.greenSpaces,
        buildings: town.buildings,
        bridges: town.bridges,
        river: town.river,
        count,
      }),
    merchants: (): StallMerchant[] =>
      economy.businesses.map((business) => ({
        businessId: business.id,
        businessType: business.type,
        businessName: business.name,
        inventoryId: business.inventoryId,
        residentId: business.ownerResidentIds[0] ?? business.staffResidentIds[0],
        goods: stockedGoods(economy.inventories.get(business.inventoryId)),
      })),
    goodsForEvent: (event) => festivalMarketGoods(event.definitionId),
  });
  engine.attachStallSource(stalls);

  // A stall sale is an ordinary purchase: household cash out, merchant cash in,
  // one unit off that merchant's shelf, one trade in the ledger.
  const stallTrade = new StallTradeSystem({
    catalog: economy.catalog,
    prices: economy.prices,
    inventories: economy.inventories,
    engine: economy.transactions,
    stalls,
    businessOf: (businessId) => economy.businessById(businessId),
    householdOfResident: (residentId) => economy.householdOf(residentId),
    householdAccountOf: (householdId) => economy.accountOfHousehold(householdId),
    householdInventoryOf: (householdId) => economy.inventoryOfHousehold(householdId),
    seed: town.config.seed,
  });

  // Venues come from two places: buildings that hold guests, and the civic
  // places the walk network already names (parks, market streets, temples,
  // docks, bridges). The event layer only needs ids and a headcount limit.
  const venues = buildVenueIndex(town, world.workplaces);
  // The race course is not a building or a walk node, so it is planned first and
  // offered to the event layer as one narrow venue of its own.
  const festivalWater = planWaterEventZone(transport.waterway.network);
  const venuesByKind = (kind: EventVenueKind): readonly string[] => {
    switch (kind) {
      case "plaza":
        return context.locations.parks;
      case "street":
      case "market":
        return context.locations.marketRoads;
      case "temple":
        return context.locations.temples;
      case "dock":
        return (town.docks ?? []).map((dock) => dock.id);
      case "bridge":
        return (town.bridges ?? []).map((bridge) => bridge.id);
      case "waterway":
        return festivalWater ? [WATER_EVENT_VENUE_ID] : [];
    }
  };
  let eventCrowdRef: EventCrowd | null = null;
  const events = new CityEventManager({
    seed: town.config.seed,
    registry: createFestivalRegistry(),
    weather: (minute) => engine.weather.snapshotAt(minute),
    venueCapacity: (venueId) => venues.get(venueId)?.guests,
    venuesByKind,
    // The crowd layer owns the measurement; the manager only reports it.
    attendance: (eventId) => eventCrowdRef?.attendingByEvent().get(eventId) ?? 0,
  });
  const waterEvents = new WaterEventDirector({ events, boats: transport.boats, zone: festivalWater });
  const festivalArea = planFestivalArea(town);
  const festivals = new FestivalScheduler({
    events,
    stalls,
    water: waterEvents,
    venueFor: (festivalId) => (festivalId === "dragon-boat" ? null : festivalArea?.primary?.roadId ?? null),
  });
  engine.attachEventSource(festivals);

  // A festival is only real if people leave home for it. The crowd layer turns a
  // running event into household trips on the same walk network as any errand;
  // it owns no walkers and writes no schedule block.
  const eventCrowd = new EventCrowd({
    seed: town.config.seed,
    events,
    residents: world.residents,
    schedules: context.schedulesByResidentId,
    homeOf: (buildingId) => context.locations.byId.get(buildingId)?.position ?? null,
    homeSpotOf: (buildingId) => {
      const place = context.locations.byId.get(buildingId);
      const nodeId = locations.nodeIdFor(buildingId);
      return place && nodeId ? { locationId: buildingId, nodeId, position: place.position } : null;
    },
    spotsFor: (event) => gatheringSpots(event, town, navigation, locations, context, festivalWater),
    dutyFor: (event) => eventDuties(event, economy.businesses, stalls.all()),
    weather: () => engine.weather.snapshotAt(engine.clock.totalMinutes),
    onArrived: (residentId, _eventId, atMinute) => {
      stallTrade.sellTo(residentId, atMinute);
    },
    busy: (residentId) => economy.shopping.hasOpenIntentFor(residentId),
  });
  eventCrowdRef = eventCrowd;
  pedestrians.attachEventCrowd(eventCrowd);

  // Ecology watches two measurements the city already makes: the busiest public
  // place, and how many shelves are bare. Crossing a threshold books a real event
  // through the same manager the calendar uses.
  const publicSpaces = new Set<string>([
    ...context.locations.parks,
    ...context.locations.marketRoads,
    ...context.locations.riversideRoads,
  ]);
  const ecology = new UrbanEcology({
    events,
    gatherings: () => pedestrians.gatherings(8),
    publicSpaces,
    shortages: () => economy.stockAlerts(),
    seed: town.config.seed,
  });
  engine.attachEcology(ecology);
  // A paused boot or time-travel jump opens at an exact minute; read that minute
  // once so its festival stalls and river rules exist before the first frame.
  engine.refreshAtCurrentMinute();

  return {
    town,
    world,
    context,
    engine,
    runner,
    navigation,
    pedestrians,
    transport,
    economy,
    stalls,
    stallTrade,
    ecology,
    events,
    festivals,
    eventCrowd,
    waterEvents,
    festivalWater,
    navigationValidation,
    transportValidation,
  };
}


/** Walk nodes a crowd may stand on for an event, spread along the venue. */
function gatheringSpots(
  event: CityEvent,
  town: TownWorld,
  assets: NavigationAssets,
  locations: { nodeIdFor(locationId: string): string | null },
  context: SimulationContext,
  water: WaterEventZone | null,
): EventSpot[] {
  if (event.venueId === WATER_EVENT_VENUE_ID) {
    const spots: EventSpot[] = [];
    for (const dockId of water?.spectatorDockIds ?? []) {
      const nodeId = locations.nodeIdFor(dockId);
      const info = context.locations.byId.get(dockId);
      if (nodeId && info) spots.push({ locationId: dockId, nodeId, position: info.position });
    }
    return spots;
  }
  const edge = town.roads.edges.find((candidate) => candidate.id === event.venueId);
  if (edge) {
    const area = event.category === "festival" ? planFestivalArea(town) : null;
    const bankIds = [area?.north?.roadId, area?.south?.roadId].filter(
      (id): id is string => Boolean(id),
    );
    if (bankIds.includes(edge.id) && bankIds.length > 1) {
      const seen = new Set<string>();
      const spots: EventSpot[] = [];
      for (const roadId of bankIds) {
        const road = town.roads.edges.find((candidate) => candidate.id === roadId);
        if (!road) continue;
        const near = assets.network.nodes
          .map((node) => ({ node, distance: distanceToPolyline(node.position, road.points) }))
          .filter((entry) => entry.distance <= 7)
          .sort((a, b) => a.distance - b.distance || a.node.id.localeCompare(b.node.id))
          .slice(0, 6);
        for (const entry of near) {
          if (seen.has(entry.node.id)) continue;
          seen.add(entry.node.id);
          spots.push({ locationId: roadId, nodeId: entry.node.id, position: { x: entry.node.position.x, z: entry.node.position.z } });
        }
      }
      if (spots.length > 0) return spots;
    }
    const near = assets.network.nodes
      .map((node) => ({ node, distance: distanceToPolyline(node.position, edge.points) }))
      .filter((entry) => entry.distance <= 7)
      .sort((a, b) => a.distance - b.distance || a.node.id.localeCompare(b.node.id))
      .slice(0, 10);
    return near.map((entry) => ({ locationId: event.venueId, nodeId: entry.node.id, position: { x: entry.node.position.x, z: entry.node.position.z } }));
  }
  const nodeId = locations.nodeIdFor(event.venueId);
  const info = context.locations.byId.get(event.venueId);
  if (!info) return [];
  if (nodeId) return [{ locationId: event.venueId, nodeId, position: info.position }];
  // Green blocks and temple yards are valid venues without a walk node of their own.
  // Put the crowd on the nearest verge nodes instead of refusing every invitation.
  const near = assets.network.nodes
    .map((node) => ({ node, distance: Math.hypot(node.position.x - info.position.x, node.position.z - info.position.z) }))
    .filter((entry) => entry.distance <= 24)
    .sort((a, b) => a.distance - b.distance || a.node.id.localeCompare(b.node.id))
    .slice(0, 10);
  return near.map((entry) => ({
    locationId: event.venueId,
    nodeId: entry.node.id,
    position: { x: entry.node.position.x, z: entry.node.position.z },
  }));
}

/** Roles the city already owes an event: the host, its staff, its stall keepers. */
function eventDuties(
  event: CityEvent,
  businesses: readonly { buildingId: string; locationId: string; ownerResidentIds: string[]; staffResidentIds: string[] }[],
  stalls: readonly { eventId: string; merchantResidentId?: string }[],
): Map<string, "organizer" | "staff" | "vendor"> {
  const roles = new Map<string, "organizer" | "staff" | "vendor">();
  for (const business of businesses) {
    if (business.locationId !== event.venueId && business.buildingId !== event.venueId) continue;
    for (const owner of business.ownerResidentIds) roles.set(owner, "organizer");
    for (const staff of business.staffResidentIds) roles.set(staff, "staff");
  }
  for (const stall of stalls) {
    if (stall.eventId !== event.id || !stall.merchantResidentId) continue;
    roles.set(stall.merchantResidentId, "vendor");
  }
  return roles;
}

function distanceToPolyline(point: { x: number; z: number }, polyline: readonly { x: number; z: number }[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (let index = 1; index < polyline.length; index += 1) {
    const a = polyline[index - 1]!;
    const b = polyline[index]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lengthSquared = dx * dx + dz * dz;
    const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / lengthSquared));
    const distance = Math.hypot(point.x - (a.x + dx * t), point.z - (a.z + dz * t));
    if (distance < best) best = distance;
  }
  return best;
}

/** What a shop could put on a stall, largest pile first; seasonal stock must not be cut off. */
function stockedGoods(record: InventoryRecord | undefined): { goodsId: string; units: number }[] {
  if (!record) return [];
  const rows: { goodsId: string; units: number }[] = [];
  for (const item of record.items.values()) {
    const units = Math.floor(item.quantity - item.reservedQuantity);
    if (units > 0) rows.push({ goodsId: item.goodsId, units });
  }
  rows.sort((a, b) => b.units - a.units || a.goodsId.localeCompare(b.goodsId));
  return rows;
}