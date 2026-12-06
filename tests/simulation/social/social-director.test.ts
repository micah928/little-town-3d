import { describe, expect, it } from "vitest";
import { SocialDirector, type SocialCandidate, type PublicSpaces } from "../../../src/simulation/social/social-director";
import type { SocialKind } from "../../../src/simulation/social/social-types";

const SPACES: PublicSpaces = {
  teahouses: ["bldg-tea"],
  restaurants: ["bldg-restaurant"],
  temples: ["bldg-temple"],
  marketRoads: ["road-market"],
  parks: ["green-1"],
};

function person(overrides: Partial<SocialCandidate> & { residentId: string; locationId: string }): SocialCandidate {
  return {
    activity: "socializing",
    householdId: "hh-a",
    lifeStage: "adult",
    atWorkplace: false,
    ...overrides,
  };
}

function director(seed = "seed"): SocialDirector {
  return new SocialDirector({ seed, spaces: SPACES });
}

/**
 * Whether a crowd strikes up a conversation depends on a seeded roll, so a test
 * walks the scan grid until one forms instead of pinning a lucky minute.
 */
function firstScan(social: SocialDirector, crowd: readonly SocialCandidate[], from = 600, until = 900) {
  for (let minute = from; minute <= until; minute += 5) {
    const started = social.step(minute, crowd).started;
    if (started.length > 0) return { started, minute };
  }
  throw new Error("no conversation formed");
}

function firstTalk(social: SocialDirector, crowd: readonly SocialCandidate[], from = 600, until = 900) {
  const scan = firstScan(social, crowd, from, until);
  return { talk: scan.started[0], minute: scan.minute };
}

describe("社交导演", () => {
  it("同住的两人在茶坊坐下，时长有限且参与者有序", () => {
    const social = director();
    const { talk } = firstTalk(social, [
      person({ residentId: "res-2", locationId: "bldg-tea" }),
      person({ residentId: "res-1", locationId: "bldg-tea" }),
    ]);
    expect(talk.kind).toBe("family");
    expect(talk.participantIds).toEqual(["res-1", "res-2"]);
    expect(talk.endMinute - talk.startMinute).toBeGreaterThanOrEqual(6);
    expect(talk.endMinute - talk.startMinute).toBeLessThanOrEqual(18);
    expect(social.kindOf("res-1")).toBe("family");
  });

  it("正在干活的人不参与闲聊", () => {
    const social = director();
    const step = social.step(600, [
      person({ residentId: "res-1", locationId: "bldg-tea", activity: "working" }),
      person({ residentId: "res-2", locationId: "bldg-tea", activity: "crafting" }),
      person({ residentId: "res-3", locationId: "bldg-tea", activity: "studying" }),
    ]);
    expect(step.started).toHaveLength(0);
    expect(social.summary(600).active).toBe(0);
  });

  it("一次对话结束后有冷却，且不会有人同时属于两场对话", () => {
    const social = director();
    const pair = [
      person({ residentId: "res-1", locationId: "bldg-tea", householdId: "hh-a" }),
      person({ residentId: "res-2", locationId: "bldg-tea", householdId: "hh-a" }),
    ];
    const { talk: first, minute } = firstTalk(social, pair);
    expect(social.step(minute + 5, pair).started).toHaveLength(0);
    const end = first.endMinute;
    const finished = social.step(end, pair).finished;
    expect(finished.map((talk) => talk.id)).toEqual([first.id]);
    expect(social.kindOf("res-1")).toBeUndefined();
    // Inside the 45 minute cooldown nobody re-forms the same conversation.
    for (let minute = end + 5; minute < end + 45; minute += 5) {
      expect(social.step(minute, pair).started).toHaveLength(0);
    }
    // Once both cooldowns lapse the two can talk again (the pair one is 180 minutes).
    let restarted = false;
    for (let minute = end + 180; minute < end + 300 && !restarted; minute += 5) {
      restarted = social.step(minute, pair).started.length > 0;
    }
    expect(restarted).toBe(true);
  });

  it("同一时刻的对话数量按在场人数封顶", () => {
    const social = director();
    const crowd: SocialCandidate[] = [];
    for (let venue = 0; venue < 40; venue++) {
      for (let seat = 0; seat < 6; seat++) {
        crowd.push(person({ residentId: `res-${venue}-${seat}`, locationId: `bldg-tea-${venue}` }));
      }
    }
    const started = firstScan(social, crowd).started;
    expect(started.length).toBeGreaterThan(0);
    expect(started.length).toBeLessThanOrEqual(Math.round(crowd.length * 0.06));
  });

  it("店主与顾客算接待，同事重逢算同僚", () => {
    const shop = director();
    const service = firstTalk(shop, [
      person({ residentId: "res-staff", locationId: "bldg-tea", atWorkplace: true, householdId: "hh-a" }),
      person({ residentId: "res-guest", locationId: "bldg-tea", householdId: "hh-b" }),
    ]).talk;
    expect(service.kind).toBe("service");
    expect(service.participantIds).toContain("res-staff");

    const peers = director();
    const coworker = firstTalk(peers, [
      person({ residentId: "res-1", locationId: "road-market", householdId: "hh-a", workplaceId: "wp-1" }),
      person({ residentId: "res-2", locationId: "road-market", householdId: "hh-b", workplaceId: "wp-1" }),
    ]).talk;
    expect(coworker.kind).toBe("coworker");
  });

  it("同种子同序列给出同一场对话，摘要自洽", () => {
    const a = director("seed-x");
    const b = director("seed-x");
    const crowd = [
      person({ residentId: "res-1", locationId: "bldg-restaurant", householdId: "hh-a" }),
      person({ residentId: "res-2", locationId: "bldg-restaurant", householdId: "hh-b" }),
      person({ residentId: "res-3", locationId: "bldg-temple", householdId: "hh-c" }),
      person({ residentId: "res-4", locationId: "bldg-temple", householdId: "hh-d" }),
    ];
    let kinds: SocialKind[] = [];
    for (let minute = 600; minute < 700; minute += 5) {
      const left = a.step(minute, crowd);
      const right = b.step(minute, crowd);
      expect(left.started).toEqual(right.started);
      expect(left.finished).toEqual(right.finished);
      kinds = kinds.concat(left.started.map((talk) => talk.kind));
    }
    expect(a.summary(700)).toEqual(b.summary(700));
    expect(kinds.length).toBeGreaterThan(0);
    const summary = a.summary(700);
    const active = a.interactions();
    expect(summary.active).toBe(active.length);
    expect(summary.participants).toBe(active.reduce((total, talk) => total + talk.participantIds.length, 0));
    expect(Object.values(summary.byKind).reduce((total, value) => total + value, 0)).toBe(summary.active);
    expect(summary.started).toBe(summary.finished + summary.active);
  });

  it("有人离场时整场对话结束，其他参与者进入冷却", () => {
    const social = director();
    const pair = [
      person({ residentId: "res-1", locationId: "bldg-temple", householdId: "hh-a" }),
      person({ residentId: "res-2", locationId: "bldg-temple", householdId: "hh-a" }),
    ];
    const { talk, minute } = firstTalk(social, pair);
    const ended = social.releaseResident("res-1", minute + 4);
    expect(ended?.id).toBe(talk.id);
    expect(social.kindOf("res-2")).toBeUndefined();
    expect(social.summary(minute + 4).active).toBe(0);
    expect(social.step(minute + 5, pair).started).toHaveLength(0);
  });
});
