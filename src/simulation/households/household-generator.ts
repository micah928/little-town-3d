import { seededInt, seededRandom } from "../../core/random";
import type { Building } from "../../world/types";
import { createResident } from "../residents/resident-generator";
import type { Resident } from "../residents/resident-types";
import { deriveHousingCapacity, type HousingPlan, type PopulationCapacityReport } from "./housing-capacity";
import type { Household, HouseholdMember, RelationToHead } from "./household-types";

export interface HouseholdGenerationInput {
  seed: string;
  buildings: Building[];
  targetResidents: number;
  /** Stage 7 housing policy; absent keeps one household per dwelling. */
  plan?: HousingPlan;
}

export interface HouseholdGenerationResult {
  households: Household[];
  residents: Resident[];
  report: PopulationCapacityReport;
}

/** Household sizes are weighted so most homes hold four to six people. */
const SIZE_TABLE: { size: number; weight: number }[] = [
  { size: 1, weight: 0.01 },
  { size: 2, weight: 0.04 },
  { size: 3, weight: 0.1 },
  { size: 4, weight: 0.18 },
  { size: 5, weight: 0.25 },
  { size: 6, weight: 0.28 },
  { size: 7, weight: 0.14 },
];

function pickSize(rng: () => number): number {
  const total = SIZE_TABLE.reduce((sum, row) => sum + row.weight, 0);
  let roll = rng() * total;
  for (const row of SIZE_TABLE) {
    roll -= row.weight;
    if (roll <= 0) return row.size;
  }
  return SIZE_TABLE[SIZE_TABLE.length - 1].size;
}

interface MemberPlan {
  relation: RelationToHead;
  age: number;
}

/**
 * Two adults carry most homes; children stay a minority and grandparents or an
 * unmarried sibling fill the largest houses, which keeps the working-age share
 * of the town realistic.
 */
function planMembers(size: number, seed: string, houseIndex: number): MemberPlan[] {
  const rng = seededRandom(`${seed}:household:${houseIndex}`);
  const headAge = seededInt(`${seed}:head-age:${houseIndex}`, 28, 52);
  const plan: MemberPlan[] = [{ relation: "head", age: headAge }];
  if (size >= 2) plan.push({ relation: "spouse", age: Math.max(20, headAge - seededInt(`${seed}:spouse-delta:${houseIndex}`, 0, 8)) });
  if (size >= 3) plan.push({ relation: "child", age: seededInt(`${seed}:child-age:${houseIndex}:0`, 3, 16) });
  if (size >= 4) plan.push({ relation: "child", age: seededInt(`${seed}:child-age:${houseIndex}:1`, 1, 13) });
  // The eldest of the house: either a grown child still at home, or a grandparent.
  if (size >= 5) {
    const grown = rng() < 0.5;
    plan.push({
      relation: grown ? "child" : "parent",
      age: grown
        ? seededInt(`${seed}:grown-age:${houseIndex}`, 18, 26)
        : seededInt(`${seed}:elder-age:${houseIndex}`, 60, 78),
    });
  }
  if (size >= 6) plan.push({ relation: "parent", age: seededInt(`${seed}:parent-age:${houseIndex}`, 60, 78) });
  return plan.slice(0, size);
}

/**
 * Fill the town's houses with households. Housing capacity is the hard ceiling:
 * when it runs out generation stops and the report says why.
 */
export function generateHouseholds(input: HouseholdGenerationInput): HouseholdGenerationResult {
  // One dwelling rule for both pipelines: whatever deriveHousingCapacity accepts.
  const houses = input.buildings
    .filter((b) => deriveHousingCapacity(b, input.plan).residentialEnabled)
    .sort((a, b) => a.id.localeCompare(b.id));
  const households: Household[] = [];
  const residents: Resident[] = [];
  // The capacity is a property of the housing stock, so it is measured over
  // every dwelling even after the target stops new households forming.
  let capacitySum = 0;
  for (const house of houses) capacitySum += deriveHousingCapacity(house, input.plan).maxResidents;

  for (const house of houses) {
    const capacity = deriveHousingCapacity(house, input.plan);
    if (residents.length >= input.targetResidents) break;

    const rng = seededRandom(`${input.seed}:household-size:${house.id}`);
    // Stage 7 lets one roof hold several families, so the rooms are filled in
    // order and each takes at most its fair share of what is left.
    let remaining = capacity.maxResidents;
    for (let room = 0; room < capacity.householdCapacity; room++) {
      if (residents.length >= input.targetResidents || remaining <= 0) break;
      const roomsLeft = capacity.householdCapacity - room;
      const fairShare = Math.max(1, Math.floor(remaining / roomsLeft));
      // A mansion shelters an extended family; ordinary houses keep the modest
      // four-to-six distribution.
      const wanted = capacity.source === "mansion" ? 8 + Math.floor(rng() * 3) : pickSize(rng);
      const size = Math.min(remaining, fairShare, wanted);
      if (size <= 0) break;
      remaining -= size;

      const houseIndex = households.length;
      const householdId = `hh-${String(houseIndex).padStart(3, "0")}`;
      const members: HouseholdMember[] = [];
      let surname = "";

      for (const slot of planMembers(size, input.seed, houseIndex)) {
        if (residents.length >= input.targetResidents) break;
        const resident = createResident({
          seed: input.seed,
          index: residents.length,
          householdId,
          homeBuildingId: house.id,
          age: slot.age,
          role: slot.relation,
        });
        if (!surname) surname = resident.name.slice(0, 1);
        residents.push(resident);
        members.push({ residentId: resident.id, relationToHead: slot.relation });
      }

      households.push({
        id: householdId,
        name: `${surname || "某"}家`,
        homeBuildingId: house.id,
        members,
        householdSize: members.length,
      });
    }
  }

  const limitedBy: PopulationCapacityReport["limitedBy"] =
    residents.length >= input.targetResidents ? "target" : "housing";

  return {
    households,
    residents,
    report: {
      residentialBuildings: houses.length,
      totalCapacity: capacitySum,
      targetResidents: input.targetResidents,
      generatedResidents: residents.length,
      householdCount: households.length,
      limitedBy,
      note:
        residents.length >= input.targetResidents
          ? `按目标人数 ${input.targetResidents} 人停止；${houses.length} 栋民居总容量 ${capacitySum} 人`
          : `${houses.length} 栋民居已各安一户，共 ${residents.length} 人；住宅容量上限 ${capacitySum} 人，因家庭规模而非房舍不足未达目标 ${input.targetResidents} 人`,
    },
  };
}
