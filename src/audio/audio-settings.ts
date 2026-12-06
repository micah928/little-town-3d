import { AUDIO_MODES, DEFAULT_AUDIO_SETTINGS, clampVolume, type AudioMode, type AudioSettings } from "./audio-types";
import { getAudioAsset } from "./audio-manifest";

export const AUDIO_SETTINGS_KEY = "lt-audio-settings-v1";
export const AUDIO_INTENT_KEY = "lt-audio-intent-v1";

function isAudioMode(value: unknown): value is AudioMode {
  return typeof value === "string" && (AUDIO_MODES as readonly string[]).includes(value);
}

export function sanitizeAudioSettings(raw: unknown): AudioSettings {
  const source = raw && typeof raw === "object" ? (raw as Partial<AudioSettings>) : {};
  const mode = isAudioMode(source.mode) ? source.mode : DEFAULT_AUDIO_SETTINGS.mode;
  const manual = typeof source.manualTrackId === "string" && getAudioAsset(source.manualTrackId)?.type === "music" ? source.manualTrackId : DEFAULT_AUDIO_SETTINGS.manualTrackId;
  return {
    master: source.master === undefined ? DEFAULT_AUDIO_SETTINGS.master : clampVolume(Number(source.master)),
    bgm: source.bgm === undefined ? DEFAULT_AUDIO_SETTINGS.bgm : clampVolume(Number(source.bgm)),
    ambience: source.ambience === undefined ? DEFAULT_AUDIO_SETTINGS.ambience : clampVolume(Number(source.ambience)),
    city: source.city === undefined ? DEFAULT_AUDIO_SETTINGS.city : clampVolume(Number(source.city)),
    building: source.building === undefined ? DEFAULT_AUDIO_SETTINGS.building : clampVolume(Number(source.building)),
    events: source.events === undefined ? DEFAULT_AUDIO_SETTINGS.events : clampVolume(Number(source.events)),
    mode,
    muted: source.muted === true || mode === "muted",
    manualTrackId: manual,
  };
}

export function loadAudioSettings(): AudioSettings {
  if (typeof window === "undefined") return { ...DEFAULT_AUDIO_SETTINGS };
  try {
    const raw = window.localStorage.getItem(AUDIO_SETTINGS_KEY);
    return raw ? sanitizeAudioSettings(JSON.parse(raw)) : { ...DEFAULT_AUDIO_SETTINGS };
  } catch {
    return { ...DEFAULT_AUDIO_SETTINGS };
  }
}

export function saveAudioSettings(settings: AudioSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(AUDIO_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Private mode or a blocked storage partition: the session still works.
  }
}

export function readAudioIntent(): "sound" | "muted" | null {
  if (typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(AUDIO_INTENT_KEY);
    return value === "sound" || value === "muted" ? value : null;
  } catch {
    return null;
  }
}

export function saveAudioIntent(intent: "sound" | "muted"): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(AUDIO_INTENT_KEY, intent);
  } catch {
    // Non-essential preference; never block the city.
  }
}