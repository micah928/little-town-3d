import { useRef, useState } from "react";
import { useSimulationStore } from "../../render/store/useSimulationStore";
import { useTownStore } from "../../render/store/useTownStore";
import {
  captureSimulationSave,
  parseSimulationSave,
  replayMinutes,
  type SimulationSave,
} from "../../simulation/runtime/simulation-save";
import { shichenForMinute } from "../time/shichen";

/**
 * Saves are recipes, not snapshots: seed, size, population and the clock are
 * enough to rebuild the same city and replay to the same minute. The panel
 * writes a small JSON file and reads one back, replaying in chunks so the page
 * keeps painting.
 */
export function SavePanel() {
  const config = useTownStore((state) => state.config);
  const restoreSave = useTownStore((state) => state.restoreSave);
  const simulation = useSimulationStore((state) => state.simulation);
  const replayTo = useSimulationStore((state) => state.replayTo);
  const fileRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const exportSave = () => {
    if (!simulation) {
      setStatus("模拟尚未就绪");
      return;
    }
    const clock = simulation.engine.clock;
    const save = captureSimulationSave(config, clock.startMinuteOfDay, clock.totalMinutes);
    const blob = new Blob([JSON.stringify(save, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `little-town-${save.seed}-day${Math.floor(save.totalMinutes / 1440) + 1}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    setStatus(`已导出：第 ${Math.floor(save.totalMinutes / 1440) + 1} 天 ${describeMinute(save.totalMinutes)}`);
  };

  const readFile = async (file: File) => {
    setBusy(true);
    setStatus("读取存档…");
    try {
      const save = parseSimulationSave(JSON.parse(await file.text()));
      if (!save) {
        setStatus("存档格式不受支持，或超前 14 天无法重放");
        return;
      }
      await loadSave(save);
    } catch (error) {
      setStatus(error instanceof Error ? `载入失败：${error.message}` : "载入失败");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const loadSave = async (save: SimulationSave) => {
    const before = useSimulationStore.getState().simulation;
    setStatus("重建城市…");
    restoreSave(save);
    const next = await waitForSimulation(before);
    if (!next) {
      setStatus("重建失败：模拟没有重新挂载");
      return;
    }
    const target = Math.max(save.totalMinutes, save.startMinuteOfDay);
    const total = replayMinutes(save);
    setStatus(`重放 ${total} 模拟分钟…`);
    await replayTo(target, (done) => {
      if (total > 0 && (done === total || done % 1440 === 0)) {
        setStatus(`重放 ${done} / ${total} 模拟分钟`);
      }
    });
    // A loaded city waits for the player instead of drifting past the saved minute.
    useSimulationStore.getState().setPaused(true);
    setStatus(`已回到第 ${Math.floor(target / 1440) + 1} 天 ${describeMinute(target)}`);
  };

  return (
    <div className="panel">
      <h2>图志存卷</h2>
      <p className="panel-note">存档只记配方与时钟，重建后逐分钟重放，所以居民、家庭、铺中存货与账本都能原样回来。</p>
      <div className="save-row">
        <button className="layer-toggle" onClick={exportSave} disabled={busy || !simulation}>
          导出存档
        </button>
        <button
          className="layer-toggle"
          onClick={() => fileRef.current?.click()}
          disabled={busy || !simulation}
        >
          载入存档
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void readFile(file);
          }}
        />
      </div>
      <ul className="mini-list">
        <li>
          <div>
            <span>当前时刻</span>
            <em>{describeClock(simulation?.engine.clock.day, simulation?.engine.clock.minuteOfDay)}</em>
          </div>
          <b>{config.seed}</b>
        </li>
        <li>
          <div>
            <span>规模</span>
            <em>{config.width} × {config.depth} m</em>
          </div>
          <b>{config.population?.targetPopulation ?? "默认"} 人</b>
        </li>
      </ul>
      {status ? <p className="panel-note">{status}</p> : null}
    </div>
  );
}

function describeClock(day: number | undefined, minuteOfDay: number | undefined): string {
  if (typeof day !== "number" || typeof minuteOfDay !== "number") return "—";
  return `第 ${day} 天 ${shichenForMinute(minuteOfDay).quarterLabel}`;
}

function describeMinute(totalMinutes: number): string {
  return shichenForMinute(totalMinutes).quarterLabel;
}

/** The world swap is synchronous inside React effects; poll briefly for the new simulation. */
async function waitForSimulation(
  before: ReturnType<typeof useSimulationStore.getState>["simulation"],
): Promise<ReturnType<typeof useSimulationStore.getState>["simulation"]> {
  for (let attempt = 0; attempt < 120; attempt++) {
    const current = useSimulationStore.getState().simulation;
    if (current && current !== before) return current;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return null;
}