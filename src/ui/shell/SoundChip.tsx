import { effectiveMuted } from "../../audio/audio-types";
import { useAudioStore } from "../../audio/audio-store";

/*
 * The opening splash asks for a sound choice, yet Chrome only lets audio start
 * after a gesture, and a saved mute keeps the city silent for good. Once the
 * splash is gone nothing on screen says so, so this slip stays until the
 * soundscape really runs.
 */
export function SoundChip() {
  const running = useAudioStore((state) => state.status.running);
  const error = useAudioStore((state) => state.status.error);
  const starting = useAudioStore((state) => state.starting);
  const settings = useAudioStore((state) => state.settings);
  const start = useAudioStore((state) => state.startFromGesture);
  const toggleMute = useAudioStore((state) => state.toggleMute);
  const setMode = useAudioStore((state) => state.setMode);
  const setPanelOpen = useAudioStore((state) => state.setPanelOpen);
  const muted = effectiveMuted(settings);

  if (running && !muted) return null;

  const label = starting ? "正在开启声景…" : muted ? "已静音 · 点此开启声景" : "点此开启声景";
  const detail = starting ? "" : error ? "开启失败，点此重试" : muted ? "上次入城选择了静音" : "浏览器要求先有一次点击";

  return (
    <div className={muted ? "sound-chip is-muted" : "sound-chip"} role="status" aria-live="polite">
      <button
        type="button"
        className="sound-chip-main"
        disabled={starting}
        onClick={() => {
          if (starting) return;
          if (!running) {
            void start("sound");
            return;
          }
          if (settings.mode === "muted") setMode("auto");
          if (settings.muted) toggleMute();
        }}
      >
        <span className="sound-chip-glyph" aria-hidden="true">♪</span>
        <span className="sound-chip-text">
          <b>{label}</b>
          {detail ? <small>{detail}</small> : null}
        </span>
      </button>
      <button type="button" className="sound-chip-more" onClick={() => setPanelOpen(true)}>声景设置</button>
    </div>
  );
}
