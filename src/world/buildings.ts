import type { Building, BuildingType, Parcel, TownBlock, ZoneType, RoofType } from "./types";
import type { TownConfig } from "./config";
import type { WorldPoint3 } from "./coordinates";

/** Assign a building type from zone, parcel area and RNG. */
function typeForZone(
  zone: ZoneType,
  parcelArea: number,
  rng: () => number
): BuildingType {
  switch (zone) {
    case "commercial": {
      if (parcelArea > 800) return rng() < 0.5 ? "office" : "shop";
      return "shop";
    }
    case "office":
      return parcelArea > 600 ? "office" : rng() < 0.5 ? "office" : "shop";
    case "civic": {
      const roll = rng();
      if (roll < 0.45) return "school";
      if (roll < 0.75) return "civic_center";
      return "clinic";
    }
    case "residential": {
      if (parcelArea < 280) return "house";
      if (parcelArea < 550) return rng() < 0.6 ? "townhouse" : "house";
      return rng() < 0.65 ? "apartment" : "townhouse";
    }
    case "mixed":
      return parcelArea > 500 ? "shop" : "apartment";
    case "park":
      return "house"; // unused
  }
}

function floorsForType(
  type: BuildingType,
  config: TownConfig,
  rng: () => number
): number {
  const base = config.minBuildingHeight;
  const max = config.maxBuildingHeight;
  const fh = config.floorHeight;

  switch (type) {
    case "house":
      return 1 + Math.floor(rng() * 2);        // 1–2
    case "townhouse":
      return 2 + Math.floor(rng() * 2);        // 2–3
    case "apartment": {
      const f = Math.round((base + rng() * (max - base)) / fh);
      return Math.max(3, Math.min(f, Math.floor(max / fh)));
    }
    case "shop":
      return 1 + Math.floor(rng() * 2);        // 1–2
    case "office": {
      const f = Math.round((base * 1.5 + rng() * (max - base)) / fh);
      return Math.max(2, Math.min(f, Math.floor(max / fh)));
    }
    case "school":
      return 2 + Math.floor(rng() * 2);        // 2–3
    case "civic_center":
      return 1 + Math.floor(rng() * 2);
    case "clinic":
      return 2 + Math.floor(rng() * 3);        // 2–4
  }
}

function roofForType(type: BuildingType): RoofType {
  switch (type) {
    case "house":
    case "townhouse":
      return "gabled";
    case "apartment":
    case "office":
    case "shop":
    case "school":
    case "civic_center":
    case "clinic":
      return "flat";
  }
}

/** Footprint fill ratio: how much of the parcel the building occupies. */
function fillRatio(type: BuildingType, rng: () => number): number {
  switch (type) {
    case "house":       return 0.45 + rng() * 0.15;
    case "townhouse":   return 0.55 + rng() * 0.15;
    case "apartment":   return 0.55 + rng() * 0.15;
    case "shop":        return 0.60 + rng() * 0.20;
    case "office":      return 0.55 + rng() * 0.15;
    case "school":      return 0.35 + rng() * 0.15;
    case "civic_center":return 0.40 + rng() * 0.15;
    case "clinic":      return 0.45 + rng() * 0.15;
  }
}

/**
 * Place a building on each non-park parcel. The footprint is inset by
 * setback from the parcel polygon bounding rect. Building centre is the
 * parcel centre; rotation is zero (aligned to axes).
 */
export function generateBuildings(
  config: TownConfig,
  parcels: Parcel[],
  blocks: TownBlock[],
  rng: () => number
): Building[] {
  const buildings: Building[] = [];
  const blockMap = new Map(blocks.map((b) => [b.id, b]));
  let seq = 0;

  for (const parcel of parcels) {
    if (parcel.zone === "park") continue;
    if (rng() > config.buildingDensity) continue;

    const xs = parcel.polygon.map((p) => p.x);
    const zs = parcel.polygon.map((p) => p.z);
    const pMinX = Math.min(...xs);
    const pMaxX = Math.max(...xs);
    const pMinZ = Math.min(...zs);
    const pMaxZ = Math.max(...zs);
    const availW = pMaxX - pMinX - parcel.setback * 2;
    const availD = pMaxZ - pMinZ - parcel.setback * 2;

    if (availW < 4 || availD < 4) continue;

    const type = typeForZone(parcel.zone, parcel.area, rng);
    const ratio = fillRatio(type, rng);
    const width = Math.max(4, Math.min(availW, availW * ratio));
    const depth = Math.max(4, Math.min(availD, availD * ratio));

    const floors = floorsForType(type, config, rng);
    const height = floors * config.floorHeight;
    const roofType = roofForType(type);

    const block = blockMap.get(parcel.blockId);
    const position: WorldPoint3 = {
      x: parcel.center.x,
      y: 0,
      z: parcel.center.z,
    };
    const entrance: WorldPoint3 = {
      x: parcel.center.x,
      y: 0,
      z: pMinZ + parcel.setback,
    };

    buildings.push({
      id: `bldg-${(seq++).toString().padStart(4, "0")}`,
      parcelId: parcel.id,
      blockId: parcel.blockId,
      zone: parcel.zone,
      type,
      position,
      width,
      depth,
      height,
      floors,
      rotation: 0,
      roofType,
      colorVariant: Math.floor(rng() * 6),
      entrance,
      footprintArea: width * depth,
    });

    parcel.buildingId = buildings[buildings.length - 1].id;
    void block;
  }

  return buildings;
}
