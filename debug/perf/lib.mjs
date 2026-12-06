import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
export const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export function median(xs) { const a = [...xs].sort((x, y) => x - y); if (!a.length) return NaN; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; }
export function pct(xs, p) { const a = [...xs].sort((x, y) => x - y); if (!a.length) return NaN; const i = Math.min(a.length - 1, Math.max(0, Math.ceil(p * a.length) - 1)); return a[i]; }
export function spread(xs) { return Math.max(...xs) - Math.min(...xs); }
export const round = (v, n = 2) => Number.isFinite(v) ? Number(v.toFixed(n)) : null;
export async function launch(opts) {
  const port = opts.port; const profile = path.join(os.tmpdir(), 'ltperf-' + port + '-' + Date.now());
  fs.rmSync(profile, { recursive: true, force: true });
  const args = ['--headless=new', '--no-sandbox', '--no-first-run', '--hide-scrollbars', '--enable-unsafe-swiftshader', '--enable-precise-memory-info', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--force-device-scale-factor=' + (opts.dpr || 1), '--window-size=' + opts.width + ',' + opts.height, '--remote-debugging-port=' + port, '--user-data-dir=' + profile, 'about:blank'];
  if (opts.gpu === 'swiftshader') args.splice(1, 0, '--use-angle=swiftshader');
  const child = spawn(CHROME, args, { detached: true, stdio: 'ignore' }); child.unref();
  let page = null;
  for (let i = 0; i < 160 && !page; i += 1) {
    try { const r = await fetch('http://127.0.0.1:' + port + '/json/list'); if (r.ok) { const l = await r.json(); page = l.find((t) => t.type === 'page') || null; } } catch (e) { void e; }
    if (!page) await sleep(250);
  }
  if (!page) throw new Error('chrome target unavailable on ' + port);
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let seq = 0; const pending = new Map(); const logs = []; const requests = new Map();
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); if (m.error) p.reject(new Error(JSON.stringify(m.error))); else p.resolve(m.result); return; } if (m.method === 'Runtime.exceptionThrown') logs.push('EXC ' + ((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text || '').slice(0, 400)); if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') logs.push('ERR ' + m.params.entry.text.slice(0, 300)); if (m.method === 'Network.requestWillBeSent' && m.params.request && m.params.request.url) { requests.set(m.params.requestId, m.params.request.url); if (m.params.request.url.includes('.mp3') && !m.params.request.url.startsWith('data:')) logs.push('REQ ' + m.params.request.url.slice(-90) + ' | ' + JSON.stringify(m.params.initiator || {}).slice(0, 500)); } if (m.method === 'Network.loadingFailed') logs.push('NETFAIL ' + (m.params.errorText || '?') + ' ' + (requests.get(m.params.requestId) || '(unknown)').slice(0, 200)); if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || m.params.type === 'warning')) logs.push('CONSOLE ' + m.params.type + ' ' + m.params.args.map((a) => a.value || a.description || '').join(' ').slice(0, 1200)); };
  const send = (method, params) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params: params || {} })); });
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error('page eval failed: ' + JSON.stringify(r.exceptionDetails).slice(0, 400)); return r.result.value; };
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable'); await send('Network.enable'); await send('HeapProfiler.enable');
  return { send, ev, logs, close: async () => { try { await send('Browser.close'); } catch (e) { void e; } } };
}
const FRAME_HOOK = "(() => { window.__fl = []; window.__ft = []; window.__firstDrawAt = null; let last = performance.now(); const cap = 24000; const tick = (t) => { window.__fl.push(t - last); window.__ft.push(t); last = t; if (window.__fl.length > cap) { window.__fl.splice(0, window.__fl.length - cap); window.__ft.splice(0, window.__ft.length - cap); } requestAnimationFrame(tick); }; requestAnimationFrame(tick); for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) { if (!C) continue; for (const n of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) { const f = C.prototype[n]; if (!f) continue; C.prototype[n] = function (...a) { if (window.__firstDrawAt === null) window.__firstDrawAt = performance.now(); return f.apply(this, a); }; } } })();";
export async function boot(b, url, opts = {}) {
  await b.send('Emulation.setDeviceMetricsOverride', { width: opts.width, height: opts.height, deviceScaleFactor: opts.dpr || 1, mobile: !!opts.mobile });
  if (opts.touch) await b.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: FRAME_HOOK });
  if (opts.cold) { await b.send('Network.setCacheDisabled', { cacheDisabled: true }); await b.send('Network.clearBrowserCache'); }
  else await b.send('Network.setCacheDisabled', { cacheDisabled: false });
  await b.send('Page.navigate', { url });
}
export async function ready(b, timeoutMs = 90000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const ok = await b.ev('(() => { const s = window.__ltPerf && window.__ltPerf.summary(); return !!(s && s.frames > 30 && s.gpu); })()').catch(() => false);
    if (ok) return true; await sleep(300);
  }
  throw new Error('scene not ready');
}
export async function sampleWindow(b, framesWanted, capMs = 90000) {
  await b.ev('window.__ltPerf.reset()');
  const t0 = Date.now(); let frames = 0;
  while (Date.now() - t0 < capMs) { await sleep(400); frames = await b.ev('window.__ltPerf.summary().frames'); if (frames >= framesWanted) break; }
  return frames;
}
export async function perf(b) { return b.ev('(() => { const s = window.__ltPerf.summary(); return { frames: s.frames, fps: s.fps, frameMsAvg: s.frameMsAvg, frameMsP95: s.frameMsP95, frameMsMax: s.frameMsMax, drawCalls: s.drawCalls, triangles: s.triangles, gpu: s.gpu, heapMb: s.heapMb, geometries: s.geometries, textures: s.textures, programs: s.programs, windowSeconds: s.windowSeconds }; })()'); }
export async function gc(b) { try { await b.send('HeapProfiler.collectGarbage'); } catch (e) { void e; } await sleep(400); }
export async function shot(b, file) { const r = await b.send('Page.captureScreenshot', { format: 'png', fromSurface: true }); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); }
export const LOAD_INFO = "(() => { const nav = performance.getEntriesByType('navigation')[0] || {}; const res = performance.getEntriesByType('resource'); let enc = 0, dec = 0, n = 0, tEnc = 0; for (const e of res) { enc += e.encodedBodySize || 0; dec += e.decodedBodySize || 0; tEnc += e.transferSize || 0; n += 1; } const navEnc = nav.encodedBodySize || 0; return { resources: n, resourceEncodedBytes: enc, resourceDecodedBytes: dec, resourceTransferBytes: tEnc, navEncodedBytes: navEnc, totalEncodedBytes: enc + navEnc, domContentLoaded: nav.domContentLoadedEventEnd || null, loadEventEnd: nav.loadEventEnd || null, firstDrawAt: window.__firstDrawAt, dpr: window.devicePixelRatio, viewport: [innerWidth, innerHeight] }; })()";