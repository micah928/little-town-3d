import { create } from "zustand";
import { audioSourcePath, audioUrl, getAudioManager } from "./AudioManager";
import { getAudioAsset } from "./audio-manifest";
import { loadAudioSettings, saveAudioIntent, saveAudioSettings } from "./audio-settings";
import { DEFAULT_AUDIO_SETTINGS, EMPTY_AUDIO_STATUS, withMode, withMuted, type AudioMode, type AudioSettings, type AudioStatus } from "./audio-types";

interface AudioUiState {
  settings: AudioSettings;
  status: AudioStatus;
  starting: boolean;
  panelOpen: boolean;
  retryNonce: number;
  startFromGesture: (choice?: "sound" | "muted") => Promise<void>;
  updateSettings: (patch: Partial<AudioSettings>) => void;
  setMode: (mode: AudioMode) => void;
  toggleMute: () => void;
  setPanelOpen: (open: boolean) => void;
  applyStatus: (patch: Partial<AudioStatus>) => void;
  setError: (message: string | null) => void;
  retryAudio: () => void;
}

function primeAudioElement(): void {
  if (typeof window === "undefined" || window.__ltAudioWarmup) return;
  const warm = new Audio();
  warm.preload = "auto";
  warm.loop = true;
  // Silent priming: this element is unmanaged until a bgm entry adopts it, so it must never be audible on its own.
  warm.volume = 0;
  // Follow the manifest so the warm-up element hits the same file the manager will adopt.
  const asset = getAudioAsset(DEFAULT_AUDIO_SETTINGS.manualTrackId);
  if (!asset) return;
  warm.src = audioUrl(audioSourcePath(asset));
  window.__ltAudioWarmup = warm;
  void warm.play().catch(() => undefined);
}

export const useAudioStore = create<AudioUiState>((set, get) => ({
  settings: loadAudioSettings(),
  status: { ...EMPTY_AUDIO_STATUS },
  starting: false,
  panelOpen: false,
  retryNonce: 0,

  startFromGesture: async (choice = "sound") => {
    saveAudioIntent(choice);
    if (choice === "sound") primeAudioElement();
    if (choice === "muted") {
      const settings = { ...get().settings, muted: true };
      saveAudioSettings(settings);
      set({ settings, status: { ...get().status, running: false } });
      getAudioManager().applySettings(settings);
      return;
    }
    const settings = withMuted(get().settings, false);
    saveAudioSettings(settings);
    set({ settings, starting: true, status: { ...get().status, error: null } });
    try {
      const manager = getAudioManager();
      await manager.start();
      manager.applySettings(settings);
      set({
        starting: false,
        status: { ...get().status, running: manager.isRunning(), contextState: manager.contextState(), error: null },
      });
    } catch (error) {
      set({ starting: false, status: { ...get().status, running: false, error: String(error) } });
    }
  },

  updateSettings: (patch) => {
    const settings = { ...get().settings, ...patch };
    const manager = getAudioManager();
    manager.applySettings(settings);
    saveAudioSettings(settings);
    set({ settings });
  },

  setMode: (mode) => {
    const settings = withMode(get().settings, mode);
    getAudioManager().applySettings(settings);
    saveAudioSettings(settings);
    set({ settings });
    if (mode !== "muted" && !get().status.running) void get().startFromGesture("sound");
  },

  toggleMute: () => {
    const settings = withMuted(get().settings, !get().settings.muted);
    getAudioManager().applySettings(settings);
    saveAudioSettings(settings);
    set({ settings });
    if (!settings.muted && !get().status.running) void get().startFromGesture("sound");
  },

  setPanelOpen: (panelOpen) => set({ panelOpen }),
  applyStatus: (patch) => set({ status: { ...get().status, ...patch } }),
  setError: (message) => set({ status: { ...get().status, error: message } }),
  retryAudio: () => {
    getAudioManager().retryFailed();
    set({ retryNonce: get().retryNonce + 1, status: { ...get().status, error: null } });
  },
}));