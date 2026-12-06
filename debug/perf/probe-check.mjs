// Dev-only sanity probe: boots the town in headless Chrome and reports the
// renderer, frame timing and encoded resource weight. Not part of any build.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 9334;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const angle = process.argv.includes('--d3d11') ? 'd3d11' : 'swiftshader';
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const profile = path.join(os.tmpdir(), 'perf-check-' + angle);
fs.rmSync(profile, { recursive: true, force: true });
const flags = [
  '--headless=new', '--no-sandbox', '--no-first-run', '--hide-scrollbars',
  '--force-device-scale-factor=1', '--window-size=1920,1080',
  '--enable-precise-memory-info',
  '--remote-debugging-port=' + PORT, '--user-data-dir=' + profile,
];
if (angle === 'swiftshader') flags.push('--enable-unsafe-swiftshader');
else flags.push('--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu');
flags.push('about:blank');
const child = spawn(chrome, flags, { detached: true, stdio: 'ignore' });
child.unref();

async function targets() {
  for (let i = 0; i < 120; i += 1) {
    try {
      const res = await fetch('http://127.0.0.1:' + PORT + '/json/list');
      if (res.ok) { const list = await res.json(); const page = list.find((t) => t.type === 'page'); if (page) return page; }
    } catch (e) { void e; }
    await sleep(250);
  }
  throw new Error('no devtools');
}
const target = await targets();
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { socket.onopen = res; socket.onerror = rej; });
let seq = 0; const pending = new Map(); const errors = [];
socket.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); return; }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text + ' ' + (m.params.exceptionDetails.exception?.description ?? ''));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description ?? a.type).join(' '));
};
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
const evaluate = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails)); return r.result.value; };

await send('Page.enable'); await send('Runtime.enable');
await send('Log.enable').catch(() => {});
await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'http://127.0.0.1:5217/?pause=1&view=A' });
let ready = null;
for (let i = 0; i < 240; i += 1) {
  try { ready = await evaluate('window.__ltPerf ? window.__ltPerf.summary() : null'); } catch (e) { void e; }
  if (ready) break;
  await sleep(250);
}
if (!ready) { console.log(JSON.stringify({ ready: false, errors }, null, 2)); await send('Browser.close').catch(() => {}); process.exit(1); }
const info = await evaluate(`(() => {
  const gl = document.querySelector('canvas').getContext('webgl2');
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'none',
    vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : 'none',
    version: gl.getParameter(gl.VERSION),
    dpr: devicePixelRatio, inner: [innerWidth, innerHeight],
    canvas: [document.querySelector('canvas').width, document.querySelector('canvas').height],
    ua: navigator.userAgent,
    cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory ?? null,
    ltPerf: window.__ltPerf.summary(),
  };
})()`.replace(/`/g, ''));
const sample = await evaluate(`new Promise((resolve) => {
  const times = []; let last = 0;
  const tick = (t) => { if (last) times.push(t - last); last = t;
    if (times.length >= 120) { times.sort((a, b) => a - b); resolve({ n: times.length, median: times[60], p95: times[114], max: times[119] }); return; }
    requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
})`.replace(/`/g, ''));
console.log(JSON.stringify({ angle, info, sample, errors: errors.slice(0, 5) }, null, 2));
await send('Browser.close').catch(() => {});
process.exit(0);