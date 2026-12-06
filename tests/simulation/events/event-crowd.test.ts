import { describe, expect, it } from "vitest";
import { festivalOccurrences } from "../../../src/simulation/calendar/calendar";
import type { FestivalOccurrence } from "../../../src/simulation/calendar/calendar-types";
import { festivalById } from "../../../src/simulation/calendar/festival-catalog";
import { DRAGON_BOAT_PREP_EVENT_ID } from "../../../src/simulation/events/festival-events";
import { initializeTownSimulation } from "../../../src/simulation/initialize-town-simulation";
import { cityConfig } from "../../../src/world/city-scale";
import { generateTown } from "../../../src/world/generation";

const town = generateTown({ config: cityConfig("stage6") });
/** Day 0 is 1101-02-04, so a festival year here is a real Gregorian year. */
const CALENDAR_YEAR = 1101;

function occurrenceFor(id: string, year = CALENDAR_YEAR): FestivalOccurrence {
  const definition = festivalById(id);
  if (!definition) throw new Error(`unknown festival ${id}`);
  const [occurrence] = festivalOccurrences([definition], year);
  if (!occurrence) throw new Error(`no occurrence for ${id} in ${year}`);
  return occurrence;
}
const lantern = occurrenceFor("lantern-festival");
const newYearsEve = occurrenceFor("new-years-eve");
const newYear = occurrenceFor("new-year");
const dragonBoat = occurrenceFor("dragon-boat");

describe("居民真的走上街看灯", () => {
  it("灯会开场后有人被邀请、走到街上、散场自己回家", () => {
    const simulation = initializeTownSimulation(town, {
      startMinuteOfDay: 17 * 60,
      startTotalMinutes: lantern.startMinute - 5,
      forcedWeather: "clear",
      targetResidents: 120,
    });
    const { engine, festivals, eventCrowd, pedestrians, world } = simulation;

    engine.fastForward(10);
    const event = festivals.events.all().find((candidate) => candidate.definitionId === "festival:lantern-festival");
    expect(event?.status).toBe("active");
    const plan = eventCrowd.planFor(event!.id);
    expect(plan).toBeDefined();
    // Not everyone comes: the roster is a share of the people who are free.
    expect(plan!.participants.length).toBeGreaterThan(0);
    expect(plan!.participants.length).toBeLessThan(world.residents.length);
    expect(plan!.groups.length).toBeGreaterThan(1);

    engine.fastForward(30);
    expect(pedestrians.planMetrics().eventTrips).toBeGreaterThan(0);
    expect(eventCrowd.stats().arrived).toBeGreaterThan(0);
    expect(eventCrowd.attendingCount()).toBeGreaterThan(0);

    // The people at the fair are standing on the venue, not at home.
    const venue = event!.venueId;
    const standingThere = pedestrians
      .transforms()
      .filter((transform) => transform.movementState !== "walking")
      .length;
    expect(standingThere).toBeGreaterThan(0);
    const runtime = pedestrians.agentIds().map((residentId) => pedestrians.navigationRuntime(residentId));
    expect(runtime.some((entry) => entry?.currentLocationId === venue)).toBe(true);

    engine.fastForward(8 * 60 + 60);
    expect(event!.status).toBe("completed");
    expect(eventCrowd.attendingCount()).toBe(0);
    expect(eventCrowd.stats().left).toBeGreaterThan(0);
  }, 90_000);

  it("除夕深夜按规则叫醒一部分守岁的人，而不是整城空场或全体醒来", () => {
    const simulation = initializeTownSimulation(town, {
      startMinuteOfDay: 23 * 60 + 30,
      startTotalMinutes: newYearsEve.startMinute + 1,
      forcedWeather: "clear",
      targetResidents: 120,
    });
    const { engine, festivals, eventCrowd, pedestrians, world } = simulation;
    engine.fastForward(6);
    const event = festivals.events.all().find((candidate) => candidate.definitionId === "festival:new-years-eve");
    expect(event?.status).toBe("active");
    const plan = eventCrowd.planFor(event!.id);
    expect(plan).toBeDefined();
    expect(plan!.participants.length).toBeGreaterThan(0);
    expect(plan!.participants.length).toBeLessThan(world.residents.length);
    expect(eventCrowd.stats().available).toBeGreaterThan(0);
    expect(eventCrowd.stats().candidates).toBeGreaterThan(plan!.participants.length);
    engine.fastForward(60);
    expect(eventCrowd.stats().byActivity["family-reunion"]).toBeGreaterThan(0);
    expect(pedestrians.transforms().some((transform) => transform.festivalActivity === "family-reunion")).toBe(true);
  }, 90_000);

  it("元日清晨把睡着的居民叫起来拜年，访客真的进到别人家", () => {
    const simulation = initializeTownSimulation(town, {
      startMinuteOfDay: 5 * 60,
      startTotalMinutes: newYear.startMinute,
      forcedWeather: "clear",
      targetResidents: 120,
    });
    const { engine, festivals, eventCrowd, pedestrians, world } = simulation;

    engine.fastForward(6);
    const event = festivals.events.all().find((candidate) => candidate.definitionId === "festival:new-year");
    expect(event?.status).toBe("active");
    const plan = eventCrowd.planFor(event!.id);
    expect(plan).toBeDefined();
    // The ordinary sleep block still covers dawn; a New Year call overrides it.
    expect(plan!.participants.length).toBeGreaterThan(0);

    const visit = eventCrowd.visitFor(event!.id);
    expect(visit).not.toBeNull();
    expect(visit!.hostHouseholds.length).toBeGreaterThan(0);
    expect(visit!.assignments.length).toBeGreaterThan(0);
    expect(visit!.assignments.every((entry) => entry.hostHouseholdId !== entry.guestHouseholdId)).toBe(true);

    let invitation = null;
    for (const resident of world.residents) {
      const candidate = eventCrowd.invitationFor(resident.id, engine.clock.totalMinutes);
      if (candidate?.hostHouseholdId) {
        invitation = candidate;
        break;
      }
    }
    expect(invitation).not.toBeNull();
    expect(invitation!.activity).toBe("visiting");
    expect(invitation!.festivalActivity).toBe("new-year-visit");
    expect(invitation!.hostHouseholdId).toBeDefined();

    engine.fastForward(120);
    expect(eventCrowd.stats().byActivity["new-year-visit"]).toBeGreaterThan(0);
    expect(eventCrowd.stats().hosts).toBeGreaterThan(0);
    const hostLocations = new Set(visit!.hostSpots.map((spot) => spot.locationId));
    const atHost = world.residents.some((resident) => {
      const runtime = pedestrians.navigationRuntime(resident.id);
      return runtime?.currentLocationId ? hostLocations.has(runtime.currentLocationId) : false;
    });
    expect(atHost).toBe(true);
    // Hosts are chosen from households outside the visiting crowd, so they stay home.
    const guestHouseholds = new Set(plan!.groups.map((group) => group.groupId));
    expect(visit!.hostHouseholds.every((householdId) => !guestHouseholds.has(householdId))).toBe(true);
    expect(world.residents.length).toBeGreaterThan(plan!.participants.length);
  }, 90_000);
  it("端午开赛前先到河岸包粽，赛船要等包粽散场才下水", () => {
    const simulation = initializeTownSimulation(town, {
      startMinuteOfDay: 8 * 60,
      startTotalMinutes: dragonBoat.startMinute - 60,
      forcedWeather: "clear",
      targetResidents: 120,
    });
    const { engine, festivals, eventCrowd, waterEvents } = simulation;

    engine.fastForward(20);
    const prep = festivals.events.all().find((event) => event.definitionId === DRAGON_BOAT_PREP_EVENT_ID);
    expect(prep?.status).toBe("active");
    expect(eventCrowd.planFor(prep!.id)?.participants.length).toBeGreaterThan(0);
    expect(eventCrowd.activityForEvent(prep!)?.kind).toBe("dragon-boat-prepare");
    expect(eventCrowd.stats().byActivity["dragon-boat-prepare"]).toBeGreaterThan(0);
    // Wrapping zongzi is not a race: no hull may launch before the heat.
    expect(waterEvents.stats().racing).toBe(0);

    engine.fastForward(40);
    const race = festivals.events.all().find((event) => event.definitionId === "festival:dragon-boat");
    expect(prep?.status).toBe("completed");
    expect(race?.status).toBe("active");
  }, 90_000);
});