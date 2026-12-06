import { describe, expect, it } from "vitest";
import {
  RiverPresence,
  SCORE_CATALOGUE,
  buildingAmbienceAt,
  daylightPhase,
  nextMusicId,
  pendingScoreSlots,
  planAmbience,
  planBuilding,
  planCity,
  planFestivalAmbience,
  planMusic,
  planWeather,
  festivalDrums,
  sceneLabel,
  scoreSlot,
  SOLAR_TERM_PROFILES,
  solarTermProfile,
  zonesForPosition,
} from "../../src/audio/audio-plan";
import { getAudioAsset } from "../../src/audio/audio-manifest";
import { DEFAULT_AUDIO_SETTINGS, type AudioSettings } from "../../src/audio/audio-types";
import type { SunTimes } from "../../src/simulation/almanac/almanac-types";
import type { TownWorld } from "../../src/world/types";

const base: AudioSettings = { ...DEFAULT_AUDIO_SETTINGS };
const winterSun: SunTimes = { sunrise: 7 * 60, sunset: 17 * 60, daylightMinutes: 10 * 60 };

describe("real dusk and night from the almanac", () => {
  it("uses sunrise and sunset, not fixed clock hours", () => {
    expect(daylightPhase(10 * 60, winterSun)).toBe("day");
    expect(daylightPhase(16 * 60, winterSun)).toBe("dusk");
    expect(daylightPhase(17 * 60 + 50, winterSun)).toBe("deep-night");
    expect(daylightPhase(2 * 60, winterSun)).toBe("deep-night");
    expect(sceneLabel(10 * 60, winterSun)).toBe("白日");
    expect(sceneLabel(16 * 60 + 30, winterSun)).toBe("黄昏");
    expect(sceneLabel(23 * 60, winterSun)).toBe("深夜");
  });
});

describe("audio music priority", () => {
  it("plays 01 by day, 02 on the river, seasons in green space, 03 at dusk and 04 at night", () => {
    expect(planMusic(base, 10 * 60).id).toBe("music-01");
    expect(planMusic(base, 10 * 60, { zones: { ambience: "river", urban: true, civic: false } }).id).toBe("music-02");
    expect(planMusic(base, 10 * 60, { season: "summer", zones: { ambience: "forest", urban: false, civic: false } }).id).toBe("music-06");
    expect(planMusic(base, 17 * 60, { sun: winterSun }).id).toBe("music-03");
    expect(planMusic(base, 21 * 60).id).toBe("music-04");
    const dusk = planMusic(base, 16 * 60 + 20, { sun: winterSun });
    expect(dusk.origin).toBe("auto");
    expect(dusk.fadeSeconds).toBe(7);
  });

  it("lets a manual track win over festival and weather until the listener returns to auto", () => {
    const locked = planMusic({ ...base, mode: "manual", manualTrackId: "music-07" }, 21 * 60, { festivalId: "lantern-festival", weather: "heavy-rain" });
    expect(locked.id).toBe("music-07");
    expect(locked.origin).toBe("manual");
    expect(locked.reason).toContain("固定曲目");
    // A retired sample id can never be promoted into the score.
    expect(planMusic({ ...base, mode: "manual", manualTrackId: "bgm-lantern" }, 10 * 60).id).toBe("music-01");
  });

  it("gives festivals the highest automatic priority and a shorter fade", () => {
    const lantern = planMusic(base, 21 * 60, { festivalId: "lantern-festival", weather: "heavy-rain" });
    expect(lantern.id).toBe("music-11");
    expect(lantern.origin).toBe("festival");
    expect(lantern.fadeSeconds).toBe(5);
    expect(planMusic(base, 10 * 60, { festivalId: "dragon-boat" }).id).toBe("music-12");
    expect(planMusic(base, 10 * 60, { festivalId: "mid-autumn" }).id).toBe("music-07");
  });

  it("switches to the weather score without dropping the ambience bed", () => {
    const rain = planMusic(base, 10 * 60, { weather: "heavy-rain" });
    expect(rain.id).toBe("music-09");
    expect(rain.origin).toBe("weather");
    expect(rain.fadeSeconds).toBe(5);
    expect(planMusic(base, 21 * 60, { weather: "snow" }).id).toBe("music-10");
    expect(planMusic({ ...base, muted: true }, 10 * 60).id).toBeNull();
    expect(planMusic({ ...base, mode: "ambience" }, 10 * 60).id).toBeNull();
  });

  it("preloads the next track only when the scene is about to change", () => {
    expect(nextMusicId(base, 15 * 60 + 20, { sun: winterSun })).toBe("music-03");
    expect(nextMusicId(base, 10 * 60, { sun: winterSun })).toBeNull();
  });

  it("covers all twelve delivered slots and has nothing pending", () => {
    expect(SCORE_CATALOGUE.map((entry) => entry.slot)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(pendingScoreSlots()).toEqual([]);
    for (const slot of [1, 4, 12]) expect(scoreSlot(slot)?.status).toBe("final");
    expect(getAudioAsset(scoreSlot(11)?.assetId)?.title).toBe("上元·灯火万家");
  });
});

describe("audio ambience, city, building and weather beds", () => {
  it("separates nature from city life", () => {
    expect(planAmbience(base, "river").id).toBe("amb-river-flow");
    expect(planAmbience(base, "market").id).toBeNull();
    expect(planCity(base, true).id).toBe("amb-market-bed");
    expect(planCity(base, false).id).toBeNull();
    expect(planCity({ ...base, mode: "music" }, true).id).toBeNull();
  });

  it("maps real building archetypes to their own interior recordings", () => {
    expect(planBuilding(base, "restaurant").id).toBe("amb-tavern-glasses");
    expect(planBuilding(base, "teahouse").id).toBe("amb-teahouse-brewing");
    expect(planBuilding(base, "school").id).toBe("amb-school-study");
    expect(planBuilding(base, "courtyard-mansion").id).toBe("amb-courtyard");
    expect(planBuilding(base, "temple").id).toBeNull();
    expect(planBuilding(base, "house").id).toBeNull();
    expect(planBuilding({ ...base, muted: true }, "school").id).toBeNull();
  });

  it("layers rain, snow and wind beds independently of the score", () => {
    expect(planWeather(base, "light-rain").id).toBe("amb-eaves-rain");
    expect(planWeather(base, "moderate-rain").id).toBe("amb-eaves-rain");
    expect(planWeather(base, "heavy-rain").id).toBe("amb-downpour");
    expect(planWeather(base, "snow").id).toBe("amb-winter-wind-snow");
    expect(planWeather(base, "overcast").id).toBe("amb-strong-wind");
    expect(planWeather(base, "clear").id).toBe("amb-light-breeze");
    expect(planWeather({ ...base, mode: "music" }, "heavy-rain").id).toBeNull();
    expect(planFestivalAmbience(base, "lantern-festival").id).toBe("amb-festival-drums");
    expect(planFestivalAmbience(base, "mid-autumn").id).toBeNull();
    expect(planFestivalAmbience(base, null).id).toBeNull();
  });

  it("keeps the market bed under the river bank instead of dropping it", () => {
    const world = {
      river: { width: 60, bankWidth: 6, centerline: [{ x: 0, z: 0 }, { x: 400, z: 0 }] },
      greenSpaces: [],
      blocks: [
        { zone: "commercial", center: { x: 100, z: 30 } },
        { zone: "civic", center: { x: 300, z: 30 } },
      ],
    } as unknown as TownWorld;
    const onTheBank = zonesForPosition(world, 120, 8);
    expect(onTheBank.ambience).toBe("river");
    expect(onTheBank.urban).toBe(true);
    expect(onTheBank.civic).toBe(false);
    expect(zonesForPosition(world, 300, 20).civic).toBe(true);
    expect(zonesForPosition(world, 900, 600).urban).toBe(false);
  });

  it("detects an interior from the real footprint and entrance, not a raycast", () => {
    const world = {
      buildings: [
        { id: "tea", position: { x: 0, y: 0, z: 0 }, rotation: 0, width: 10, depth: 8, entrance: { x: 0, z: 5 }, historical: { archetype: "teahouse" } },
        { id: "home", position: { x: 100, y: 0, z: 0 }, rotation: 0, width: 10, depth: 8, entrance: { x: 100, z: 5 }, historical: { archetype: "house" } },
      ],
    } as unknown as TownWorld;
    expect(buildingAmbienceAt(world, 0, 0)?.archetype).toBe("teahouse");
    expect(buildingAmbienceAt(world, 0, 16)?.atDoor).toBe(true);
    expect(buildingAmbienceAt(world, 100, 0)).toBeNull();
    expect(buildingAmbienceAt(world, 40, 0)).toBeNull();
  });

  it("holds the river corridor through hysteresis and the switch cooldown", () => {
    const presence = new RiverPresence(60_000, 20_000);
    expect(presence.update(true, 0)).toBe(true);
    expect(presence.update(false, 10_000)).toBe(true);
    expect(presence.update(false, 40_000)).toBe(true);
    expect(presence.update(false, 61_000)).toBe(false);
    expect(presence.update(true, 62_000)).toBe(false);
    expect(presence.update(true, 125_000)).toBe(true);
  });

  it("keeps all twenty-four solar terms and a neutral fallback", () => {
    expect(Object.keys(SOLAR_TERM_PROFILES)).toHaveLength(24);
    expect(solarTermProfile("立春").label).toBe("东风解冻");
    expect(solarTermProfile("白露").note).toContain("钟声");
    expect(solarTermProfile("未定").label).toBe("节气未定");
    expect(solarTermProfile(null).ambienceGain).toBe(1);
  });

  it("mounts festival drums only for the drum festivals", () => {
    expect(festivalDrums("lantern-festival")).toBe(true);
    expect(festivalDrums("dragon-boat")).toBe(true);
    expect(festivalDrums("mid-autumn")).toBe(false);
    expect(festivalDrums(null)).toBe(false);
  });
});