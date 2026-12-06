import { useEffect } from "react";
import { getAudioManager, mediaElementPlayback } from "../../audio/AudioManager";
import { AMBIENCE_GROUPS, MUSIC_ASSETS, getAudioAsset } from "../../audio/audio-manifest";
import { useAudioStore } from "../../audio/audio-store";
import { effectiveMuted, type AudioBus, type AudioMode } from "../../audio/audio-types";

const MODES: { id: AudioMode; label: string; hint: string }[] = [
  { id: "auto", label: "自动匹配", hint: "按时辰、天气与所在街巷自动切换" },
  { id: "ambience", label: "仅环境音", hint: "只留水声、风声与市声" },
  { id: "music", label: "纯音乐", hint: "只留主曲，不加一过性音效" },
  { id: "manual", label: "固定曲目", hint: "锁定一首，不被场景自动换掉" },
  { id: "muted", label: "静音", hint: "停止所有声部" },
];

type VisibleAudioBus = Exclude<AudioBus, "weather">;

const BUS_LABELS: { id: VisibleAudioBus; label: string; hint: string }[] = [
  { id: "bgm", label: "音乐", hint: "十二首正式曲目" },
  { id: "ambience", label: "环境", hint: "河、林与天气床" },
  { id: "city", label: "市声", hint: "市集、脚步与车马" },
  { id: "building", label: "建筑", hint: "酒楼、茶坊、学堂、钟声" },
  { id: "events", label: "节庆", hint: "鼓乐、编钟与烟花" },
];

const CATEGORY_LABELS: Record<string, string> = {
  city: "城内白日",
  river: "河运",
  dusk: "黄昏",
  night: "夜色",
  season: "四季",
  weather: "天气",
  festival: "节庆",
  market: "市井",
  architecture: "建筑",
};

const ORIGIN_LABELS: Record<string, string> = {
  auto: "随场景自动切换",
  manual: "固定曲目",
  festival: "节庆选曲",
  weather: "天气选曲",
  none: "未播放",
};

const ZONE_LABELS: Record<string, string> = {
  forest: "林间",
  river: "汴河",
  market: "市集",
  civic: "官署",
  none: "街巷",
};

const MANUAL_GROUPS: { label: string; categories: string[] }[] = [
  { label: "城内外与晨昏", categories: ["city", "river", "dusk", "night"] },
  { label: "四季", categories: ["season"] },
  { label: "天气", categories: ["weather"] },
  { label: "节庆", categories: ["festival"] },
];

interface SliderProps {
  label: string;
  hint: string;
  state: string;
  value: number;
  onChange: (value: number) => void;
  onCommit?: () => void;
}

function Slider({ label, hint, state, value, onChange, onCommit }: SliderProps) {
  return (
    <label className="audio-slider" title={hint}>
      <span className="audio-slider-head"><b>{label}</b><i className="audio-slider-state">{state}</i><em>{Math.round(value * 100)}%</em></span>
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={Math.round(value * 100)}
        onChange={(event) => onChange(Number(event.target.value) / 100)}
        onPointerUp={onCommit}
        onKeyUp={onCommit}
      />
    </label>
  );
}

export function SoundPanel() {
  const open = useAudioStore((state) => state.panelOpen);
  const settings = useAudioStore((state) => state.settings);
  const status = useAudioStore((state) => state.status);
  const starting = useAudioStore((state) => state.starting);
  const setPanelOpen = useAudioStore((state) => state.setPanelOpen);
  const updateSettings = useAudioStore((state) => state.updateSettings);
  const setMode = useAudioStore((state) => state.setMode);
  const toggleMute = useAudioStore((state) => state.toggleMute);
  const start = useAudioStore((state) => state.startFromGesture);
  const retryAudio = useAudioStore((state) => state.retryAudio);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPanelOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setPanelOpen]);

  if (!open) return null;
  const muted = effectiveMuted(settings);
  const music = getAudioAsset(status.musicId);
  const ambience = getAudioAsset(status.ambienceId);
  const city = getAudioAsset(status.cityId);
  const building = getAudioAsset(status.buildingId);
  const weather = getAudioAsset(status.weatherId);
  const festival = getAudioAsset(status.festivalId);
  const zoneName = ZONE_LABELS[status.zone] ?? status.zone;

  const localFile = mediaElementPlayback();
  const spatial = localFile
    ? { tone: "idle", text: "普通播放模式 · 空间定位未启用", detail: "双击打开的本地文件不能定位声音，按左右声道播放；用 serve.py 打开才有空间声景。" }
    : status.spatialError
      ? { tone: "warn", text: "空间音源加载失败 · 已切换兼容播放", detail: status.spatialError }
      : status.running
        ? { tone: "live", text: "空间声景运行中", detail: status.spatialSources.length ? status.spatialSources.length + " 个定位音源在耳界内：" + status.spatialSources.slice(0, 3).join("、") : "尚未有定位音源进入耳界" }
        : { tone: "idle", text: "空间声景待启用", detail: "启用后按镜头位置与朝向定位。" };

  const trackMeta = [
    status.trackCategory ? CATEGORY_LABELS[status.trackCategory] ?? status.trackCategory : null,
    status.scene || null,
    ORIGIN_LABELS[status.trackOrigin] ?? null,
  ]
    .filter((part, index, all): part is string => Boolean(part) && all.indexOf(part) === index)
    .join(" · ");
  const voices = [
    status.routeMode === "spatial" && status.spatialSources.length ? "3D 声景·" + status.spatialSources.length + " 源" : null,
    ambience ? "环境·" + ambience.title : null,
    city ? "市声·" + city.title : null,
    building ? "建筑·" + building.title : null,
    weather ? "天气·" + weather.title : null,
    festival ? "节庆·" + festival.title : null,
  ].filter((entry): entry is string => Boolean(entry));
  const shownVoices = voices.length > 4 ? [...voices.slice(0, 4), "另 " + (voices.length - 4) + " 部"] : voices;
  // Preview the bus with a sustained recording; a one-shot would end before the slider settles.
  const preview: Partial<Record<VisibleAudioBus, [string, number]>> = {
    ambience: ["amb-river-flow", 0.8],
    city: ["amb-market-bed", 0.9],
    building: ["amb-school-study", 0.9],
    events: ["amb-festival-drums", 0.8],
  };
  const previewBus = (bus: VisibleAudioBus, value: number) => {
    const cue = preview[bus];
    if (!cue || !status.running || muted || value <= 0) return;
    void getAudioManager().playEffect(cue[0], cue[1], bus, true);
  };
  const stateOf = (bus: VisibleAudioBus): string => {
    if (muted) return "已静音";
    if (!status.running) return "未启用";
    if (bus === "bgm") return music ? music.title : "未播放";
    if (bus === "ambience") return ambience ? ambience.title : status.routeMode === "spatial" ? "3D 河声与林风" : "此处无声源";
    if (bus === "city") return city ? city.title : status.routeMode === "spatial" ? "3D 市集与脚步" : "此处无声源";
    if (bus === "building") return building ? building.title : status.routeMode === "spatial" ? "3D 建筑室内" : "此处无室内声源";
    return status.festivalId ? (festival ? festival.title : "节庆中") : status.routeMode === "spatial" ? "3D 节庆声部" : "随节庆触发";
  };

  return (
    <div className="audio-panel-layer" onPointerDown={(event) => { if (event.target === event.currentTarget) setPanelOpen(false); }}>
      <section className="audio-panel" role="dialog" aria-modal="true" aria-label="声景设置">
        <header className="audio-panel-head">
          <div><p className="audio-eyebrow">声景 · 宋韵</p><h2>汴京听得见</h2></div>
          <button type="button" className="audio-close" aria-label="关闭声景设置" onClick={() => setPanelOpen(false)}>×</button>
        </header>

        <div className={status.running && !muted ? "audio-live is-live" : "audio-live"}>
          <span className="audio-live-dot" aria-hidden="true" />
          <div>
            <b>{muted ? "已静音" : status.running ? "声景运行中" : "声景未启用"}</b>
            <small>{status.running ? zoneName + " · " + (status.reason.split(" / ")[0] || "等待场景") : "点击下方按钮启用；浏览器不会自动播放"}</small>
          </div>
        </div>

        {!status.running && !muted ? (
          <button type="button" className="audio-start" disabled={starting} onClick={() => void start("sound")}>
            {starting ? "正在启用…" : "启用声景"}
          </button>
        ) : null}
        {status.error ? (
          <div className="audio-error-box">
            <p className="audio-error">{status.error}</p>
            <button type="button" className="audio-start" onClick={retryAudio}>重试音频</button>
          </div>
        ) : null}

        <div className="audio-section">
          <div className="audio-section-title"><b>入城模式</b><span>{MUSIC_ASSETS.length} 首正式曲 · {AMBIENCE_GROUPS.length} 组环境音</span></div>
          <div className="audio-modes" role="group" aria-label="声景模式">
            {MODES.map((entry) => (
              <button key={entry.id} type="button" className={settings.mode === entry.id ? "active" : ""} title={entry.hint} onClick={() => setMode(entry.id)}>{entry.label}</button>
            ))}
          </div>
          {settings.mode === "manual" ? (
            <label className="audio-select">固定曲目
              <select value={settings.manualTrackId} onChange={(event) => updateSettings({ manualTrackId: event.target.value })}>
                {MANUAL_GROUPS.map((group) => (
                  <optgroup key={group.label} label={group.label}>
                    {MUSIC_ASSETS.filter((asset) => group.categories.includes(asset.category)).map((asset) => (
                      <option key={asset.id} value={asset.id}>{asset.catalogNo ? asset.catalogNo + ". " : ""}{asset.title}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
          ) : null}
        </div>

        <div className="audio-section">
          <div className="audio-section-title"><b>此刻声景</b><span>画面实时状态，不是计划值</span></div>
          <div className="audio-now">
            <b>{status.trackTitle ?? "暂无主音乐"}</b>
            <small>{trackMeta || "等待时辰"}</small>
            <small className="audio-now-route">{status.routeMode === "spatial" ? "3D 定位路由" : "元素直放路由"} · {status.solarTerm ? "节气 " + status.solarTerm + " · " + status.termNote : "节气未定"}</small>
            <small className="audio-now-voices">{muted ? "已静音 · 声源保持在原处，恢复即接上" : shownVoices.length ? "正在发声：" + shownVoices.join(" / ") : "正在发声：仅主音乐"}</small>
          </div>
          <div className={"audio-spatial-state is-" + spatial.tone}>
            <span className="audio-spatial-dot" aria-hidden="true" />
            <div><b>{spatial.text}</b><small>{spatial.detail}</small></div>
          </div>
        </div>

        <div className="audio-section">
          <div className="audio-section-title"><b>音量</b><span>总音量常驻，其余可展开</span></div>
          <Slider label="总音量" hint="所有声部的总线，实时生效" state="总线" value={settings.master} onChange={(value) => updateSettings({ master: value })} />
          <details className="audio-advanced">
            <summary>音量细调 · 五个声部</summary>
            <div className="audio-volume-grid">
              {BUS_LABELS.map((bus) => (
                <Slider
                  key={bus.id}
                  label={bus.label}
                  hint={bus.hint}
                  state={stateOf(bus.id)}
                  value={settings[bus.id]}
                  onChange={(value) => updateSettings({ [bus.id]: value })}
                  onCommit={() => previewBus(bus.id, settings[bus.id])}
                />
              ))}
            </div>
          </details>
        </div>

        <footer className="audio-panel-foot">
          <button type="button" className={muted ? "audio-mute is-muted" : "audio-mute"} onClick={toggleMute}>
            {muted ? "恢复声景" : "一键静音"}
          </button>
          <p>偏好已记住 · 全部为正式录音，缺项如实留白</p>
        </footer>
      </section>
    </div>
  );
}