import { seededInt, seededRandom } from "../../core/random";
import { generateResidentName } from "./resident-names";
import { lifeStageForAge, type Resident, type ResidentSeedInput } from "./resident-types";

const ROLE_TEXT: Record<ResidentSeedInput["role"], { role: string; description: string }> = {
  head: { role: "家主", description: "承担一家生计的当家人" },
  spouse: { role: "主妇", description: "操持家务、照看铺面的内当家" },
  child: { role: "孩童", description: "在巷子里长大的孩子" },
  parent: { role: "长辈", description: "颐养天年的家中长辈" },
  sibling: { role: "亲眷", description: "依附本家生活的亲眷" },
  relative: { role: "寄居亲眷", description: "借住本宅的远亲" },
  dependent: { role: "受养人", description: "由本家抚养的幼小" },
};

const PERSONALITY_TAGS = [
  "勤快", "寡言", "健谈", "精于算计", "乐善好施", "急性子", "细心", "好奇",
  "守规矩", "爱热闹", "手巧", "沉稳",
];

const APPEARANCE_PRESETS = ["plain", "merchant", "artisan", "boatman", "elder", "child"];

/** Mint one person. Pure: same input always yields the same resident. */
export function createResident(input: ResidentSeedInput): Resident {
  const rng = seededRandom(`${input.seed}:resident:${input.index}`);
  const female = input.role === "spouse" || rng() < 0.5;
  const name = generateResidentName(input.seed, input.index, female);
  const text = ROLE_TEXT[input.role];
  const tags = Array.from({ length: seededInt(`${input.seed}:resident-tags:${input.index}`, 1, 3) }, () =>
    PERSONALITY_TAGS[Math.floor(rng() * PERSONALITY_TAGS.length)]
  );
  const appearancePreset =
    input.age >= 60 ? "elder" : input.age <= 17 ? "child" : APPEARANCE_PRESETS[Math.floor(rng() * 4)];
  return {
    id: `res-${String(input.index).padStart(4, "0")}`,
    name: name.full,
    age: input.age,
    lifeStage: lifeStageForAge(input.age),
    householdId: input.householdId,
    homeBuildingId: input.homeBuildingId,
    scheduleId: "",
    profile: {
      role: text.role,
      description: text.description,
      personalityTags: Array.from(new Set(tags)),
      appearancePreset,
    },
  };
}
