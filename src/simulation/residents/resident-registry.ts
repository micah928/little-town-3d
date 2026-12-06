import type { Resident } from "./resident-types";

/** Immutable indexes over the generated population. */
export class ResidentRegistry {
  private readonly byIdMap = new Map<string, Resident>();
  private readonly byHouseholdMap = new Map<string, Resident[]>();
  private readonly byHomeMap = new Map<string, Resident[]>();

  constructor(residents: Resident[]) {
    for (const resident of residents) {
      this.byIdMap.set(resident.id, resident);
      push(this.byHouseholdMap, resident.householdId, resident);
      push(this.byHomeMap, resident.homeBuildingId, resident);
    }
  }

  get size(): number {
    return this.byIdMap.size;
  }

  all(): Resident[] {
    return Array.from(this.byIdMap.values());
  }

  byId(id: string): Resident | undefined {
    return this.byIdMap.get(id);
  }

  byHousehold(householdId: string): Resident[] {
    return this.byHouseholdMap.get(householdId) ?? [];
  }

  byHomeBuilding(buildingId: string): Resident[] {
    return this.byHomeMap.get(buildingId) ?? [];
  }
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}
