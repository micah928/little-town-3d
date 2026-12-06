import { MUSIC_ASSETS, getAudioAsset } from "./audio-manifest";
import { effectiveMuted, type AudioSettings, type AudioZone } from "./audio-types";
import type { TownWorld } from "../world/types";
import type { WeatherType } from "../simulation/weather/weather-types";
import type { SunTimes } from "../simulation/almanac/almanac-types";
import type { SolarTerm } from "../simulation/calendar/calendar-types";
import type { HistoricalArchetype } from "../data/styles/northern-song/architecture-config";

export interface AudioDecision {
  id: string | null;
  reason: string;
  /** Why this track won; the panel names it instead of guessing from the scenery. */
  origin?: "auto" | "manual" | "festival" | "weather";
  /** Crossfade duration for this hand-off, per the brief's transition table. */
  fadeSeconds: number;
}

export type AudioSeason = "spring" | "summer" | "autumn" | "winter";

export interface MusicContext {
  festivalId?: string | null;
  season?: AudioSeason | string | null;
  weather?: WeatherType;
  /** Real sunrise/sunset from the almanac; fixed clock hours are forbidden. */
  sun?: SunTimes | null;
  zones?: AudioZones | null;
}

/** The score hand-off timing the brief asks for. */
export const FADE_MUSIC = 7;
export const FADE_FESTIVAL = 5;
export const FADE_WEATHER = 5;
export const FADE_AMBIENCE = 3;

/** Fallback only when a snapshot has no almanac yet; real sun always wins. */
const FALLBACK_SUN: SunTimes = { sunrise: 5 * 60 + 30, sunset: 18 * 60 + 30, daylightMinutes: 13 * 60 };

/** Festival wishes map to catalogue slots 11 and 12. */
const FESTIVAL_SLOTS: Record<string, { slot: number; label: string }> = {
  "new-years-eve": { slot: 11, label: "除夕" },
  "new-year": { slot: 11, label: "元日" },
  "lantern-festival": { slot: 11, label: "上元" },
  "dragon-boat": { slot: 12, label: "端午" },
  "mid-autumn": { slot: 7, label: "中秋" },
};

/** The twelve delivered slots, titled exactly as the brief names them. */
export const SCORE_SLOT_TITLES: readonly { slot: number; title: string }[] = [
  { slot: 1, title: "东京晓市" },
  { slot: 2, title: "汴水流光" },
  { slot: 3, title: "汴水夕照" },
  { slot: 4, title: "东京梦华" },
  { slot: 5, title: "春·杏花烟雨" },
  { slot: 6, title: "夏·汴河荷风" },
  { slot: 7, title: "秋·平湖秋月" },
  { slot: 8, title: "冬·雪落东京" },
  { slot: 9, title: "雨·烟雨汴梁" },
  { slot: 10, title: "雪·寒江夜泊" },
  { slot: 11, title: "上元·灯火万家" },
  { slot: 12, title: "端午·汴河竞渡" },
];

export interface ScoreSlot {
  slot: number;
  assetId: string;
  status: "final";
}

/** All twelve slots are delivered recordings; no procedural sample occupies the score. */
export const SCORE_CATALOGUE: readonly ScoreSlot[] = MUSIC_ASSETS
  .filter((asset) => asset.catalogNo !== null)
  .map((asset) => ({ slot: asset.catalogNo as number, assetId: asset.id, status: "final" as const }))
  .sort((a, b) => a.slot - b.slot);

export function scoreSlot(slot: number): ScoreSlot | undefined {
  return SCORE_CATALOGUE.find((entry) => entry.slot === slot);
}

/** Slots nobody has delivered; empty now, kept so the panel and tests agree. */
export function pendingScoreSlots(): { slot: number; title: string }[] {
  return SCORE_SLOT_TITLES.filter((entry) => !scoreSlot(entry.slot));
}

function trackOf(slot: number): ReturnType<typeof getAudioAsset> {
  return getAudioAsset(scoreSlot(slot)?.assetId);
}

function decision(assetId: string | null, reason: string, fadeSeconds: number, origin?: AudioDecision["origin"]): AudioDecision {
  return { id: assetId, reason, fadeSeconds, origin };
}

function isWet(weather: WeatherType | undefined): boolean {
  return weather === "light-rain" || weather === "moderate-rain" || weather === "heavy-rain";
}

export type DaylightPhase = "deep-night" | "dusk" | "day";

/**
 * Real dusk and deep night, straight from the almanac's sunrise/sunset.
 * dusk starts an hour before sunset; full dark is 50 minutes after it.
 */
export function daylightPhase(minuteOfDay: number, sun?: SunTimes | null): DaylightPhase {
  const minute = ((Math.round(minuteOfDay) % 1440) + 1440) % 1440;
  const times = sun ?? FALLBACK_SUN;
  if (minute < times.sunrise - 30 || minute >= times.sunset + 50) return "deep-night";
  if (minute >= times.sunset - 60) return "dusk";
  return "day";
}

/** A human name for the scene; it follows the same sun the scheduler uses. */
export function sceneLabel(minuteOfDay: number, sun?: SunTimes | null): string {
  const phase = daylightPhase(minuteOfDay, sun);
  if (phase === "deep-night") return "深夜";
  if (phase === "dusk") return "黄昏";
  return "白日";
}

/**
 * Music priority: mute > manual > festival > weather > day/night > season.
 *
 * 01 is the daytime city default, 02 takes over on the river corridor, 05–08
 * replace it only in green spaces, 03 owns real dusk and 04 owns full dark.
 * A manual pick is never overridden until the listener returns to auto.
 */
export function planMusic(settings: AudioSettings, minuteOfDay: number, context: MusicContext = {}): AudioDecision {
  if (effectiveMuted(settings) || settings.mode === "ambience") return decision(null, "静音或仅环境音", FADE_MUSIC);

  if (settings.mode === "manual") {
    const manual = getAudioAsset(settings.manualTrackId);
    if (manual && manual.type === "music") return decision(manual.id, `固定曲目·${manual.title}`, FADE_MUSIC, "manual");
  }

  const festivalSlot = context.festivalId ? FESTIVAL_SLOTS[context.festivalId] : undefined;
  if (festivalSlot) {
    const festival = trackOf(festivalSlot.slot);
    if (festival) return decision(festival.id, `节庆·${festivalSlot.label}·${festival.title}`, FADE_FESTIVAL, "festival");
  }

  const weatherSlot = isWet(context.weather) ? 9 : context.weather === "snow" ? 10 : null;
  if (weatherSlot !== null) {
    const weather = trackOf(weatherSlot);
    if (weather) return decision(weather.id, `天气·${weather.title}`, FADE_WEATHER, "weather");
  }

  const phase = daylightPhase(minuteOfDay, context.sun);
  if (phase === "deep-night") {
    const night = trackOf(4);
    if (night) return decision(night.id, `深夜·${night.title}`, FADE_MUSIC, "auto");
    return decision(null, "深夜·正式曲待制作", FADE_MUSIC);
  }
  if (phase === "dusk") {
    const dusk = trackOf(3);
    if (dusk) return decision(dusk.id, `黄昏·${dusk.title}`, FADE_MUSIC, "auto");
    return decision(null, "黄昏·正式曲待制作", FADE_MUSIC);
  }

  const zone = context.zones?.ambience ?? "none";
  if (zone === "river") {
    const river = trackOf(2);
    if (river) return decision(river.id, `河运·${river.title}`, FADE_MUSIC, "auto");
  }
  if (zone === "forest") {
    const seasonSlot = seasonFor(context.season);
    if (seasonSlot !== null) {
      const seasonal = trackOf(seasonSlot);
      if (seasonal) return decision(seasonal.id, `${seasonLabel(context.season)}·${seasonal.title}`, FADE_MUSIC, "auto");
    }
  }
  const day = trackOf(1);
  if (day) return decision(day.id, `白日·${day.title}`, FADE_MUSIC, "auto");
  return decision(null, "白日·正式曲待制作", FADE_MUSIC);
}

function seasonFor(season: string | null | undefined): number | null {
  if (season === "spring") return 5;
  if (season === "summer") return 6;
  if (season === "autumn") return 7;
  if (season === "winter") return 8;
  return null;
}

function seasonLabel(season: string | null | undefined): string {
  if (season === "spring") return "春";
  if (season === "summer") return "夏";
  if (season === "autumn") return "秋";
  if (season === "winter") return "冬";
  return "四季";
}

/** The next track the clock will want, used only to preload; the panel never shows it. */
export function nextMusicId(settings: AudioSettings, minuteOfDay: number, context: MusicContext = {}, lookaheadMinutes = 45): string | null {
  const next = planMusic(settings, minuteOfDay + lookaheadMinutes, context).id;
  return next && next !== planMusic(settings, minuteOfDay, context).id ? next : null;
}

/** River water is the one nature bed that follows the listener along the corridor. */
export function planAmbience(settings: AudioSettings, zone: AudioZone, _weather?: WeatherType): AudioDecision {
  if (effectiveMuted(settings) || settings.mode === "music") return decision(null, "静音或纯音乐", FADE_AMBIENCE);
  if (zone === "river") return decision("amb-river-flow", "汴河·流水", FADE_AMBIENCE);
  return decision(null, "自然环境留白", FADE_AMBIENCE);
}

/** City life on its own bus so the market bed can be mixed apart from nature. */
export function planCity(settings: AudioSettings, urban: boolean, _weather?: WeatherType): AudioDecision {
  if (effectiveMuted(settings) || settings.mode === "music") return decision(null, "静音或纯音乐", FADE_AMBIENCE);
  if (urban) return decision("amb-market-bed", "市集·街区", FADE_AMBIENCE);
  return decision(null, "城外留白", FADE_AMBIENCE);
}

/**
 * Interior life keys off the building's real archetype and the listener standing
 * inside its footprint (or at its door), never off a per-frame raycast.
 */
export function planBuilding(settings: AudioSettings, archetype: HistoricalArchetype | null): AudioDecision {
  if (effectiveMuted(settings) || settings.mode === "music") return decision(null, "静音或纯音乐", FADE_AMBIENCE);
  const mapping: Partial<Record<HistoricalArchetype, { id: string; label: string }>> = {
    restaurant: { id: "amb-tavern-glasses", label: "酒楼·杯盏" },
    teahouse: { id: "amb-teahouse-brewing", label: "茶坊·煮水" },
    school: { id: "amb-school-study", label: "学堂·书斋" },
    "courtyard-mansion": { id: "amb-courtyard", label: "四合院·庭院" },
  };
  const entry = archetype ? mapping[archetype] : undefined;
  if (entry) return decision(entry.id, entry.label, FADE_AMBIENCE);
  return decision(null, "檐下留白", FADE_AMBIENCE);
}

/** Weather beds: one bed at a time, crossfaded 4–6 s, layered over the scene score. */
export function planWeather(settings: AudioSettings, weather: WeatherType | undefined): AudioDecision {
  if (effectiveMuted(settings) || settings.mode === "music") return decision(null, "静音或纯音乐", FADE_WEATHER);
  if (weather === "heavy-rain") return decision("amb-downpour", "天气·暴雨", FADE_WEATHER);
  if (isWet(weather)) return decision("amb-eaves-rain", "天气·细雨", FADE_WEATHER);
  if (weather === "snow") return decision("amb-winter-wind-snow", "天气·风雪", FADE_WEATHER);
  if (weather === "overcast") return decision("amb-strong-wind", "天气·阴沉", FADE_WEATHER);
  return decision("amb-light-breeze", "天气·微风", FADE_WEATHER);
}

/** Only the processional festivals carry drums; mid-autumn keeps its moon score and adds no lantern drums. */
const DRUM_FESTIVALS = new Set(["new-years-eve", "new-year", "lantern-festival", "dragon-boat"]);

/** Only the drum festivals mount the festival drum bed; mid-autumn keeps its own score. */
export function festivalDrums(festivalId: string | null): boolean {
  return festivalId !== null && DRUM_FESTIVALS.has(festivalId);
}

export function planFestivalAmbience(settings: AudioSettings, festivalId: string | null): AudioDecision {
  if (!festivalId) return decision(null, "", FADE_AMBIENCE);
  if (effectiveMuted(settings) || settings.mode === "music") return decision(null, "静音或纯音乐", FADE_AMBIENCE);
  if (festivalId === "mid-autumn") return decision(null, "中秋·不奏上元鼓乐", FADE_AMBIENCE);
  if (!festivalDrums(festivalId)) return decision(null, "此节无鼓乐", FADE_AMBIENCE);
  return decision("amb-festival-drums", "节庆·鼓乐", FADE_AMBIENCE);
}

export function weatherGainFactor(weather?: WeatherType): number {
  if (isWet(weather)) return 0.82;
  if (weather === "heavy-rain") return 0.7;
  if (weather === "fog") return 0.78;
  if (weather === "snow") return 0.9;
  return 1;
}

export interface AudioZones {
  /** Nature bed: the river and park corridor, which sits beside the streets rather than replacing them. */
  ambience: AudioZone;
  /** Inside the built-up town footprint, so the market bed can be heard. */
  urban: boolean;
  /** Inside the civic quarter, where the courtyard bus has something to say. */
  civic: boolean;
}

const TOWN_MARGIN = 40;
const CIVIC_RADIUS = 45;

function distanceToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lengthSquared = dx * dx + dz * dz;
  if (lengthSquared === 0) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lengthSquared));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

function nearestRiverDistance(world: TownWorld, x: number, z: number): number {
  const river = world.river;
  if (!river || river.centerline.length < 2) return Number.POSITIVE_INFINITY;
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < river.centerline.length - 1; i += 1) {
    const a = river.centerline[i];
    const b = river.centerline[i + 1];
    best = Math.min(best, distanceToSegment(x, z, a.x, a.z, b.x, b.z));
  }
  return best;
}

/** Coarse listener zones; no per-frame geometry, only the centreline/parks/blocks. */
export function zonesForPosition(world: TownWorld, x: number, z: number): AudioZones {
  let ambience: AudioZone = "none";
  if (world.river) {
    const riverWidth = world.river.width * 0.5 + world.river.bankWidth + 18;
    if (nearestRiverDistance(world, x, z) <= riverWidth) ambience = "river";
  }
  if (ambience === "none") {
    for (const green of world.greenSpaces) {
      const radius = Math.sqrt(Math.max(1, green.area) / Math.PI) + 12;
      if (Math.hypot(x - green.center.x, z - green.center.z) <= radius) {
        ambience = "forest";
        break;
      }
    }
  }
  let nearestCivic = Number.POSITIVE_INFINITY;
  let nearestBlock = Number.POSITIVE_INFINITY;
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (const block of world.blocks) {
    nearestBlock = Math.min(nearestBlock, Math.hypot(x - block.center.x, z - block.center.z));
    if (block.zone === "civic" || block.zone === "office") nearestCivic = Math.min(nearestCivic, Math.hypot(x - block.center.x, z - block.center.z));
    minX = Math.min(minX, block.center.x);
    maxX = Math.max(maxX, block.center.x);
    minZ = Math.min(minZ, block.center.z);
    maxZ = Math.max(maxZ, block.center.z);
  }
  const insideFootprint = Number.isFinite(minX) && x >= minX - TOWN_MARGIN && x <= maxX + TOWN_MARGIN && z >= minZ - TOWN_MARGIN && z <= maxZ + TOWN_MARGIN;
  return { ambience, urban: insideFootprint || nearestBlock <= 70, civic: nearestCivic <= CIVIC_RADIUS };
}

/** A single label for the panel; the buses themselves read AudioZones. */
export function zoneForPosition(world: TownWorld, x: number, z: number): AudioZone {
  const zones = zonesForPosition(world, x, z);
  if (zones.ambience !== "none") return zones.ambience;
  if (zones.civic) return "civic";
  if (zones.urban) return "market";
  return "none";
}

export interface BuildingAmbience {
  archetype: HistoricalArchetype;
  buildingId: string;
  /** Metres to the footprint wall; 0 means the listener stands inside. */
  distance: number;
  atDoor: boolean;
}

/**
 * Indoor/porch detection from the building's real footprint and entrance only:
 * the listener must be inside the rotated rectangle (3 m grace) or within 12 m
 * of the entrance on the door side. No raycasts, no per-frame geometry queries.
 */
export function buildingAmbienceAt(world: TownWorld, x: number, z: number): BuildingAmbience | null {
  let best: BuildingAmbience | null = null;
  for (const building of world.buildings) {
    const archetype = building.historical?.archetype;
    if (!archetype) continue;
    const distances: Partial<Record<HistoricalArchetype, 1>> = { restaurant: 1, teahouse: 1, school: 1, "courtyard-mansion": 1 };
    if (!distances[archetype]) continue;
    const dx = x - building.position.x;
    const dz = z - building.position.z;
    const cos = Math.cos(-building.rotation);
    const sin = Math.sin(-building.rotation);
    const localX = dx * cos - dz * sin;
    const localZ = dx * sin + dz * cos;
    const overX = Math.abs(localX) - (building.width * 0.5 + 3);
    const overZ = Math.abs(localZ) - (building.depth * 0.5 + 3);
    const inside = overX <= 0 && overZ <= 0;
    const insideDistance = inside ? 0 : Math.hypot(Math.max(0, overX), Math.max(0, overZ));
    const doorDistance = Math.hypot(x - building.entrance.x, z - building.entrance.z);
    const atDoor = doorDistance <= 12;
    const distance = Math.min(insideDistance, atDoor ? doorDistance : Number.POSITIVE_INFINITY);
    if (!inside && !atDoor) continue;
    if (best && distance >= best.distance) continue;
    best = { archetype, buildingId: building.id, distance, atDoor };
  }
  return best;
}

/**
 * River presence with hysteresis and a 60 s switch cooldown, so a listener
 * walking the bank does not flip the 02/01 score on every poll.
 */
export class RiverPresence {
  private active = false;
  private outsideSince: number | null = null;
  private lastSwitch = Number.NEGATIVE_INFINITY;

  constructor(private readonly enterCooldownMs = 60_000, private readonly exitHoldMs = 20_000) {}

  update(inside: boolean, nowMs: number): boolean {
    if (inside) {
      this.outsideSince = null;
      if (!this.active && nowMs - this.lastSwitch >= this.enterCooldownMs) {
        this.active = true;
        this.lastSwitch = nowMs;
      }
      return this.active;
    }
    if (!this.active) return false;
    if (this.outsideSince === null) this.outsideSince = nowMs;
    if (nowMs - this.outsideSince >= this.exitHoldMs && nowMs - this.lastSwitch >= this.enterCooldownMs) {
      this.active = false;
      this.lastSwitch = nowMs;
      this.outsideSince = null;
    }
    return this.active;
  }

  get isActive(): boolean {
    return this.active;
  }
}

export interface SolarTermProfile {
  label: string;
  nature: "breeze" | "wind" | "rain" | "snow" | "none";
  /** Multiplier on the ambience bed only; the score and weather remain untouched. */
  ambienceGain: number;
  note: string;
}

/**
 * The twenty-four terms tune the living bed, not the score. Each entry names
 * what the air is doing in Bianjing at that term, so the panel can say why the
 * ambience sits slightly softer or brighter without inventing another track.
 */
export const SOLAR_TERM_PROFILES: Readonly<Record<SolarTerm, SolarTermProfile>> = {
  立春: { label: "东风解冻", nature: "breeze", ambienceGain: 1.0, note: "河岸初醒，市声渐起" },
  雨水: { label: "细雨润城", nature: "rain", ambienceGain: 0.98, note: "檐水与河声略厚" },
  惊蛰: { label: "虫醒春雷", nature: "breeze", ambienceGain: 1.0, note: "林间虫声初动" },
  春分: { label: "昼夜均分", nature: "breeze", ambienceGain: 1.02, note: "全日市声舒展" },
  清明: { label: "踏青微雨", nature: "rain", ambienceGain: 0.96, note: "雨声压低远处人语" },
  谷雨: { label: "雨生百谷", nature: "rain", ambienceGain: 0.98, note: "水汽饱满，河声偏暖" },
  立夏: { label: "薰风入市", nature: "breeze", ambienceGain: 1.0, note: "市集人声转盛" },
  小满: { label: "麦气初盈", nature: "breeze", ambienceGain: 1.0, note: "街巷车马渐密" },
  芒种: { label: "梅雨催耕", nature: "rain", ambienceGain: 0.98, note: "雨声与脚步同层" },
  夏至: { label: "日长人倦", nature: "breeze", ambienceGain: 1.02, note: "树荫下风声更清" },
  小暑: { label: "荷风送凉", nature: "breeze", ambienceGain: 1.0, note: "水岸凉意可闻" },
  大暑: { label: "蝉噪午街", nature: "breeze", ambienceGain: 0.98, note: "午后市声略收" },
  立秋: { label: "金风初动", nature: "wind", ambienceGain: 1.0, note: "檐角风铃渐显" },
  处暑: { label: "暑气渐退", nature: "wind", ambienceGain: 1.02, note: "夜风开始清亮" },
  白露: { label: "露白风清", nature: "wind", ambienceGain: 0.98, note: "远处钟声更易听见" },
  秋分: { label: "秋色平分", nature: "breeze", ambienceGain: 1.0, note: "市声与风声均衡" },
  寒露: { label: "露寒风紧", nature: "wind", ambienceGain: 0.98, note: "风过巷口更明显" },
  霜降: { label: "霜落瓦冷", nature: "wind", ambienceGain: 0.96, note: "石阶脚步更脆" },
  立冬: { label: "朔风入城", nature: "wind", ambienceGain: 1.0, note: "室内声部更突出" },
  小雪: { label: "薄雪初覆", nature: "snow", ambienceGain: 0.98, note: "街巷吸声，脚步变闷" },
  大雪: { label: "雪满汴梁", nature: "snow", ambienceGain: 1.0, note: "风雪压低远处市声" },
  冬至: { label: "长夜围炉", nature: "wind", ambienceGain: 0.96, note: "室内杯盏与煮水更近" },
  小寒: { label: "寒气侵衣", nature: "wind", ambienceGain: 0.96, note: "檐下风铃清冷" },
  大寒: { label: "岁暮风寒", nature: "wind", ambienceGain: 0.94, note: "万物收声，只余风与钟" },
};

const SOLAR_TERM_FALLBACK: SolarTermProfile = { label: "节气未定", nature: "none", ambienceGain: 1, note: "按当前天气与环境声播放" };

export function solarTermProfile(term: SolarTerm | string | null | undefined): SolarTermProfile {
  if (!term) return SOLAR_TERM_FALLBACK;
  return SOLAR_TERM_PROFILES[term as SolarTerm] ?? SOLAR_TERM_FALLBACK;
}
