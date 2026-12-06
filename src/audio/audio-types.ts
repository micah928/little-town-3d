export const AUDIO_MODES = ["auto", "ambience", "music", "manual", "muted"] as const;
export type AudioMode = (typeof AUDIO_MODES)[number];

export const AUDIO_BUSES = ["bgm", "ambience", "weather", "city", "building", "events"] as const;
export type AudioBus = (typeof AUDIO_BUSES)[number];

export type AudioZone = "forest" | "river" | "market" | "civic" | "none";

export interface AudioSettings {
  master: number;
  bgm: number;
  ambience: number;
  city: number;
  building: number;
  events: number;
  mode: AudioMode;
  muted: boolean;
  manualTrackId: string;
}

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  master: 1,
  bgm: 0.25,
  ambience: 0.2,
  city: 0.16,
  building: 0.18,
  events: 0.25,
  mode: "auto",
  muted: false,
  manualTrackId: "music-01",
};

/** Why the current track was chosen, so the panel can say auto or hand-picked. */
export type TrackOrigin = "auto" | "manual" | "festival" | "weather" | "none";

/** The one route that owns the four world buses: real 3D emitters, or the file:// element fallback. */
export type AudioRoute = "element" | "spatial";

export interface AudioStatus {
  running: boolean;
  contextState: string;
  musicId: string | null;
  trackTitle: string | null;
  trackCategory: string | null;
  trackOrigin: TrackOrigin;
  scene: string;
  routeMode: AudioRoute;
  solarTerm: string | null;
  termNote: string;
  ambienceId: string | null;
  cityId: string | null;
  buildingId: string | null;
  weatherId: string | null;
  festivalId: string | null;
  spatialSources: string[];
  spatialError: string | null;
  reason: string;
  zone: AudioZone;
  error: string | null;
}

export const EMPTY_AUDIO_STATUS: AudioStatus = {
  running: false,
  contextState: "closed",
  musicId: null,
  trackTitle: null,
  trackCategory: null,
  trackOrigin: "none",
  scene: "",
  routeMode: "element",
  solarTerm: null,
  termNote: "",
  ambienceId: null,
  cityId: null,
  buildingId: null,
  weatherId: null,
  festivalId: null,
  spatialSources: [],
  spatialError: null,
  reason: "",
  zone: "none",
  error: null,
};

export function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function effectiveMuted(settings: AudioSettings): boolean {
  return settings.muted || settings.mode === "muted";
}

/** Picking a mode is a playback request: only "muted" brings the mute flag along. */
export function withMode(settings: AudioSettings, mode: AudioMode): AudioSettings {
  return { ...settings, mode, muted: mode === "muted" };
}

/** Leaving mute must also leave the "muted" mode, otherwise every plan stays empty and nothing can be heard. */
export function withMuted(settings: AudioSettings, muted: boolean): AudioSettings {
  const mode = !muted && settings.mode === "muted" ? "auto" : settings.mode;
  return { ...settings, muted, mode };
}

/** One-shot city and festival cues follow the same intent: "纯音乐" asks for the score alone. */
export function allowsEffects(settings: AudioSettings): boolean {
  return !effectiveMuted(settings) && settings.mode !== "music";
}

export function masterGain(settings: AudioSettings): number {
  return effectiveMuted(settings) ? 0 : clampVolume(settings.master);
}

/** Bus slider alone; the master gain is applied once, by the master node or the element path. */
export function busLevel(settings: AudioSettings, bus: AudioBus): number {
  const level = bus === "bgm" ? settings.bgm : bus === "ambience" || bus === "weather" ? settings.ambience : bus === "city" ? settings.city : bus === "building" ? settings.building : settings.events;
  return clampVolume(level);
}