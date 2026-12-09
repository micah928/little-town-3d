import { useEffect, useState } from "react";
import type { BridgeheadStatus } from "../../simulation/bridgehead-physics/bridgehead-simulation";
import { getBridgeheadStandHandle } from "../../render/bridgehead/bridgehead-stand-bridge";

const PHASE_LABEL: Record<string, string> = {
  waiting: "待命",
  approach: "靠近货箱",
  carrying: "搬运中",
  settling: "货箱落地中",
  delivered: "已送达",
  dropped: "搬运中断",
};

const panelStyle = {
  position: "fixed" as const,
  top: 16,
  left: 16,
  width: 272,
  padding: "14px 16px",
  borderRadius: 12,
  background: "rgba(26, 22, 18, 0.82)",
  color: "#f4ead9",
  font: "13px/1.55 \"PingFang SC\", \"Microsoft YaHei\", sans-serif",
  backdropFilter: "blur(6px)",
  boxShadow: "0 10px 30px rgba(0,0,0,0.35)",
  zIndex: 40,
};

const buttonStyle = {
  flex: "1 1 0",
  padding: "6px 0",
  borderRadius: 7,
  border: "1px solid rgba(244,234,217,0.28)",
  background: "rgba(244,234,217,0.08)",
  color: "#f4ead9",
  cursor: "pointer",
  font: "inherit",
};

export function BridgeheadStandPanel() {
  const [status, setStatus] = useState<BridgeheadStatus | null>(null);
  const [fps, setFps] = useState(0);
  const [paused, setPaused] = useState(false);
  const [wind, setWind] = useState(true);
  const [debug, setDebug] = useState(false);

  useEffect(() => {
    let last = performance.now();
    let generated = 0;
    let rafId = 0;
    const tick = () => {
      generated += 1;
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    const timer = window.setInterval(() => {
      const handle = getBridgeheadStandHandle();
      if (!handle) return;
      const next = handle.status();
      setStatus(next);
      setPaused(handle.paused());
      setWind(handle.windOn());
      setDebug(handle.debugVisible());
      const now = performance.now();
      if (now - last > 1000) {
        setFps(Math.round((generated * 1000) / (now - last)));
        generated = 0;
        last = now;
      }
    }, 200);
    return () => {
      window.clearInterval(timer);
      cancelAnimationFrame(rafId);
    };
  }, []);

  const action = (fn: (handle: NonNullable<ReturnType<typeof getBridgeheadStandHandle>>) => void) => () => {
    const handle = getBridgeheadStandHandle();
    if (handle) fn(handle);
  };

  return (
    <div style={panelStyle}>
      <div style={{ fontSize: 16, fontWeight: 700, letterSpacing: 1 }}>桥头商贸与水运物理实验场</div>
      <div style={{ opacity: 0.6, fontSize: 11, marginBottom: 10 }}>虹桥桥头 · Rapier 物理 · 汴京实景资产</div>
      <Row label="搬运" value={status ? PHASE_LABEL[status.cargo.phase] ?? status.cargo.phase : "—"} />
      <Row label="已完成" value={status ? String(status.cargo.deliveries) : "—"} />
      <Row label="路点" value={status ? status.cargo.waypoint + "/" + status.cargo.waypoints : "—"} />
      <Row label="本次" value={status && status.carryElapsedSeconds > 0 ? status.carryElapsedSeconds.toFixed(1) + " s" : "—"} />
      <Row label="刚体 / 碰撞体" value={status ? status.bodyCount + " / " + status.colliderCount : "—"} />
      <Row label="物理步" value={status ? status.stepCount + " (" + status.subSteps + ")" : "—"} />
      <Row label="物理耗时" value={status ? status.stepMs.toFixed(2) + " ms" : "—"} />
      <Row label="帧率" value={fps > 0 ? fps + " FPS" : "—"} />
      <Row label="船体吃水" value={status ? status.boat.draft.toFixed(3) + " m" : "—"} />
      <Row label="缆绳张力" value={status ? status.boat.ropeTension.toFixed(0) + " N" : "—"} />
      <Row label="采样点入水" value={status ? status.boat.submergedPoints + " / 4" : "—"} />
      <Row label="流速" value={status ? status.water.flowSpeed.toFixed(2) + " m/s" : "—"} />

      <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
        <button style={buttonStyle} onClick={action((h) => h.togglePause())}>{paused ? "继续" : "暂停"}</button>
        <button style={buttonStyle} onClick={action((h) => h.resetCargo())}>重置搬运</button>
        <button style={buttonStyle} onClick={action((h) => h.resetAll())}>重置全部</button>
      </div>
      <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
        <button style={buttonStyle} onClick={action((h) => { h.toggleWind(); })}>微风：{wind ? "开" : "关"}</button>
        <button style={buttonStyle} onClick={action((h) => h.setDebug(!debug))}>碰撞调试：{debug ? "开" : "关"}</button>
      </div>
      <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
        <button style={buttonStyle} onClick={action((h) => h.setCurrent(1, 0, 0.42))}>顺流 +X</button>
        <button style={buttonStyle} onClick={action((h) => h.setCurrent(-1, 0, 0.42))}>逆流 −X</button>
        <button style={buttonStyle} onClick={action((h) => h.setCurrent(0.72, 0.69, 0.55))}>斜向</button>
      </div>
      <label style={{ display: "block", marginTop: 8, fontSize: 11, opacity: 0.75 }}>
        流速 {status ? status.water.flowSpeed.toFixed(2) : "0.42"} m/s
        <input
          type="range"
          min={0}
          max={1.2}
          step={0.02}
          defaultValue={0.42}
          style={{ width: "100%" }}
          onChange={(event) => {
            const speed = Number(event.currentTarget.value);
            const handle = getBridgeheadStandHandle();
            handle?.setCurrent(1, 0, speed);
          }}
        />
      </label>
      <label style={{ display: "block", marginTop: 4, fontSize: 11, opacity: 0.75 }}>
        脚夫速度倍率
        <input
          type="range"
          min={0.5}
          max={2}
          step={0.1}
          defaultValue={1}
          style={{ width: "100%" }}
          onChange={(event) => {
            const handle = getBridgeheadStandHandle();
            handle?.setSpeed(Number(event.currentTarget.value));
          }}
        />
      </label>
      <button
        style={{ ...buttonStyle, width: "100%", marginTop: 8 }}
        onClick={() => { window.location.href = window.location.pathname; }}
      >
        退出测试场
      </button>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
      <span style={{ opacity: 0.66 }}>{label}</span>
      <span style={{ fontVariantNumeric: "tabular-nums" }}>{value}</span>
    </div>
  );
}