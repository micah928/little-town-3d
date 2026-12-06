import type { HistoricalArchetype } from "../../data/styles/northern-song/architecture-config";
import type { FloorUse } from "./frontage-types";

/**
 * Storey programme for a riverfront shop. A three- or four-storey 酒楼 is not
 * one tall room: the ground floor sells, the upper floors seat, and the top
 * floor looks out over the water.
 */
const CIVIC_GROUND: Partial<Record<HistoricalArchetype, { use: FloorUse["use"]; seats: number }>> = {
  yamen: { use: "hall", seats: 12 },
  school: { use: "classroom", seats: 24 },
  temple: { use: "shrine", seats: 16 },
};

export function floorUsesFor(archetype: HistoricalArchetype, floors: number): FloorUse[] {
  const civic = CIVIC_GROUND[archetype];
  if (civic) {
    const uses: FloorUse[] = [{ level: 1, use: civic.use, seats: civic.seats }];
    for (let level = 2; level <= floors; level++) uses.push({ level, use: "private-room", seats: 4 });
    return uses;
  }
  const uses: FloorUse[] = [];
  for (let level = 1; level <= floors; level++) {
    if (level === 1) {
      uses.push({ level, use: archetype === "warehouse" || archetype === "workshop" ? "workshop" : "shopfront", seats: 0 });
      continue;
    }
    if (archetype === "inn") {
      uses.push({ level, use: "guest-room", seats: 0 });
      continue;
    }
    if (archetype === "restaurant" || archetype === "teahouse") {
      if (level === floors && level >= 3) {
        uses.push({ level, use: "lookout", seats: archetype === "restaurant" ? 6 : 4 });
      } else if (level === 2) {
        uses.push({ level, use: "dining", seats: archetype === "restaurant" ? 16 : 10 });
      } else {
        uses.push({ level, use: "private-room", seats: archetype === "restaurant" ? 8 : 6 });
      }
      continue;
    }
    uses.push({ level, use: "private-room", seats: 4 });
  }
  return uses;
}
