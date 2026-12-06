import fs from 'node:fs'; import path from 'node:path';
import { launch, boot, ready, sampleWindow, perf, gc, shot, median, pct, round, sleep } from './lib.mjs';
const ARG = Object.fromEntries(process.argv.slice(2).map((a) => { const i = a.indexOf('='); return [a.slice(0, i), a.slice(i + 1)]; }));
const TAG = ARG.tag || 'after'; const PORT = Number(ARG.port || 5218); const BASE_PORT = Number(ARG.chromePort || 9350);
const ONLY = (ARG.only || 's1,s2,s3,s4,s5').split(',');
const OUT = ARG.out || 'debug/perf/results/stress-' + TAG + '.json';
const URLBASE = 'http://localhost:' + PORT + '/?seed=4242&pause=1&view=A&population=1200&weather=clear&at=10:00&debug=1';
const VPS = [[1920, 1080], [1024, 768]];
const HELP = [
  'window.__len = () => window.__fl.length;',
  'window.__slice = (n) => window.__fl.slice(n);',
  'window.__stats = (xs) => { const a = xs.slice().sort((x, y) => x - y); const n = a.length; if (!n) return null; const at = (q) => a[Math.min(n - 1, Math.max(0, Math.ceil(q * n) - 1))]; return { n: n, avg: a.reduce((s, v) => s + v, 0) / n, median: at(0.5), p95: at(0.95), max: a[n - 1] }; };',
  'window.__clickNav = (i) => { const items = document.querySelectorAll(".nav-item"); if (!items[i]) return false; items[i].click(); return true; };',
  'window.__click = (sel) => { const el = document.querySelector(sel); if (!el) return false; el.click(); return true; };',
  'window.__installSel = () => { window.__selEvents = []; let last = null; const grab = () => { const t = document.querySelector(".scene-card__title"); if (!t) return; const title = t.textContent || ""; const k = document.querySelector(".scene-card__kind"); const kind = k ? (k.textContent || "") : ""; if (title !== last) { last = title; window.__selEvents.push({ t: performance.now(), title: title, kind: kind }); } }; grab(); const mo = new MutationObserver(grab); mo.observe(document.body, { subtree: true, childList: true, characterData: true }); return true; };',
  'window.__setWeather = (v) => { const sels = Array.prototype.slice.call(document.querySelectorAll("select")); const s = sels.find((s) => Array.prototype.some.call(s.options, (o) => o.value === "moderate-rain")); if (!s) return "no-select"; const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, "value").set; setter.call(s, v); s.dispatchEvent(new Event("change", { bubbles: true })); return s.value; };',
  'window.__recover = (n0, switchT, thresh) => { const d = window.__fl.slice(n0); const t = window.__ft.slice(n0); if (!d.length) return { ms: null, worstMs: null, note: "no-frames" }; let start = 0; for (let i = 0; i < t.length; i += 1) { if (t[i] >= switchT) { start = i; break; } } const after = d.slice(start); const at = t.slice(start); const worstAfter = after.length ? Math.round(Math.max.apply(null, after) * 10) / 10 : null; for (let i = 0; i < after.length - 6; i += 1) { let ok = true; for (let j = i; j < i + 6; j += 1) { if (!(after[j] < thresh)) { ok = false; break; } } if (ok) return { ms: Math.round(at[i] - switchT), worstMs: worstAfter, note: "steady" }; } return { ms: null, worstMs: worstAfter, note: "not-steady-in-3s" }; };',
].join(' ');
const SEASONS = [[40, 'spring', 'moderate-rain'], [135, 'summer', 'moderate-rain'], [225, 'autumn', 'fog'], [320, 'winter', 'fog']];
const out = { build: TAG, url: URLBASE, headless: true, startedAt: new Date().toISOString(), panels: [], buildings: [], debugLayers: [], crowd: [], weather: [] };
let portSeq = BASE_PORT;
async function cell(w, h, fn) {
  const b = await launch({ port: portSeq, width: w, height: h, dpr: 1 }); portSeq += 1;
  const open = async (url) => { await boot(b, url, { width: w, height: h, dpr: 1 }); await ready(b); await b.ev(HELP); };
  const win = async (frames) => { const got = await sampleWindow(b, frames, 90000); await gc(b); const p = await perf(b); return { frames: got, fps: round(p.fps, 2), frameMsAvg: round(p.frameMsAvg, 2), frameMsP95: round(p.frameMsP95, 2), frameMsMax: round(p.frameMsMax, 2), drawCalls: p.drawCalls, triangles: p.triangles, heapMb: round(p.heapMb, 1) }; };
  try { await fn({ b, open, win }); } finally { await b.close(); await sleep(600); }
}
if (ONLY.includes('s1')) for (const [w, h] of VPS) { await cell(w, h, async ({ b, open }) => {
  await open(URLBASE); await sleep(1800); await gc(b); const heapBefore = (await perf(b)).heapMb;
  const s1 = { viewport: [w, h], cycles: 20, rounds: [] };
  for (let r = 0; r < 3; r += 1) {
    const n0 = await b.ev('window.__len()'); const t0 = await b.ev('performance.now()');
    for (let c = 0; c < 20; c += 1) {
      await b.ev('window.__clickNav(' + (c % 9) + ')');
      await b.ev('window.__click(".inspector-head .fold-all")');
      await b.ev('window.__click(".inspector-head .fold-all")');
      await b.ev('window.__click(".inspector-head .nav-collapse")');
      await sleep(25);
    }
    const t1 = await b.ev('performance.now()'); const st = await b.ev('window.__stats(window.__slice(' + n0 + '))');
    s1.rounds.push({ round: r + 1, elapsedMs: round(t1 - t0, 1), frames: st.n, frameMsMedian: round(st.median, 2), frameMsP95: round(st.p95, 2), frameMsMax: round(st.max, 2) });
    await sleep(1200);
  }
  s1.heap = { beforeMb: round(heapBefore, 1), afterCyclesNoGcMb: round((await perf(b)).heapMb, 1) };
  await gc(b); s1.heap.afterGcMb = round((await perf(b)).heapMb, 1);
  await sleep(5000); await gc(b); s1.heap.afterIdle5sGcMb = round((await perf(b)).heapMb, 1);
  s1.heap.deltaVsBeforeMb = round(s1.heap.afterIdle5sGcMb - heapBefore, 1);
  await b.ev('window.__clickNav(1)'); await sleep(400);
  await shot(b, 'docs/stage-10/sprint4-shots/' + TAG + '-stress-panels-' + w + 'x' + h + '.png');
  out.panels.push(s1); console.log('S1', JSON.stringify({ vp: [w, h], max: s1.rounds.map((r) => r.frameMsMax), heap: s1.heap }));
}); }
if (ONLY.includes('s2')) for (const [w, h] of VPS) { await cell(w, h, async ({ b, open }) => {
  await open(URLBASE); await sleep(1200); await b.ev('window.__installSel()');
  const s2 = { viewport: [w, h], clicks: 0, buildings: [], latencies: [] }; const seen = new Set(); const xs = []; const ys = [];
  for (let x = Math.round(w * 0.1); x <= Math.round(w * 0.92); x += Math.round(w * 0.04)) xs.push(x);
  for (let y = Math.round(h * 0.2); y <= Math.round(h * 0.88); y += Math.round(h * 0.05)) ys.push(y);
  let done = false;
  for (const y of ys) { for (const x of xs) {
    await b.ev('window.__t0 = performance.now()');
    await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x, y: y, button: 'none', clickCount: 0 });
    await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x, y: y, button: 'left', clickCount: 1 });
    await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x, y: y, button: 'left', clickCount: 1 });
    s2.clicks += 1;
    let hit = null;
    for (let k = 0; k < 10 && !hit; k += 1) { await sleep(18); hit = await b.ev('(window.__selEvents.find((e) => e.t > window.__t0) || null)'); }
    if (hit && hit.kind === '建筑' && !seen.has(hit.title)) { seen.add(hit.title); s2.buildings.push({ x: x, y: y, title: hit.title, latencyMs: round(hit.t - (await b.ev('window.__t0')), 1) }); }
    if (seen.size >= 20 || s2.clicks >= 240) { done = true; break; }
  } if (done) break; }
  const lats = s2.buildings.map((x) => x.latencyMs);
  s2.distinct = s2.buildings.length;
  s2.latency = lats.length ? { min: round(Math.min.apply(null, lats), 1), median: round(median(lats), 1), p95: round(pct(lats, 0.95), 1), max: round(Math.max.apply(null, lats), 1) } : null;
  await shot(b, 'docs/stage-10/sprint4-shots/' + TAG + '-stress-select-' + w + 'x' + h + '.png');
  out.buildings.push(s2); console.log('S2', JSON.stringify({ vp: [w, h], clicks: s2.clicks, distinct: s2.distinct, latency: s2.latency }));
}); }
if (ONLY.includes('s3')) for (const [w, h] of VPS) { await cell(w, h, async ({ b, open, win }) => {
  const s3 = { viewport: [w, h], off: null, on: null };
  await open(URLBASE); s3.off = await win(400);
  await open(URLBASE + '&layers=roads,buildings,green,blocks,parcels,zones,grid'); s3.on = await win(400);
  s3.delta = { fpsPct: round((s3.on.fps - s3.off.fps) / s3.off.fps * 100, 1), drawCalls: s3.on.drawCalls - s3.off.drawCalls, triangles: s3.on.triangles - s3.off.triangles };
  if (w === 1920) await shot(b, 'docs/stage-10/sprint4-shots/' + TAG + '-stress-layers-' + w + 'x' + h + '.png');
  out.debugLayers.push(s3); console.log('S3', JSON.stringify({ vp: [w, h], delta: s3.delta, off: s3.off.fps, on: s3.on.fps, dc: [s3.off.drawCalls, s3.on.drawCalls] }));
}); }
if (ONLY.includes('s4')) for (const [w, h] of VPS) { await cell(w, h, async ({ b, open, win }) => {
  await open(URLBASE); const wnd = await win(600);
  const s4 = { viewport: [w, h], source: 'main scene stage7 population=1200 (not crowd-bench)', population: 1200, window: wnd, heapNote: 'heap after forced GC in a fresh browser' };
  if (w === 1920) await shot(b, 'docs/stage-10/sprint4-shots/' + TAG + '-stress-crowd-' + w + 'x' + h + '.png');
  out.crowd.push(s4); console.log('S4', JSON.stringify({ vp: [w, h], w: wnd }));
}); }
if (ONLY.includes('s5')) for (const [w, h] of VPS) { await cell(w, h, async ({ b, open }) => {
  for (const [day, season, target] of SEASONS) {
    const s5 = { viewport: [w, h], season: season, day: day, target: target, dayRule: 'startTotalMinutes=(day-1)*1440, anchor 1101-02-04' };
    await open(URLBASE + '&day=' + day); await sleep(3000);
    const pre = await b.ev('window.__stats(window.__slice(0))');
    s5.baselineFrameMsMedian = round(pre.median, 2); s5.baselineFrameMsP95 = round(pre.p95, 2);
    await b.ev('window.__clickNav(5)'); await sleep(600);
    const n0 = await b.ev('window.__len()'); const sw = await b.ev('window.__setWeather("' + target + '")');
    const switchT = await b.ev('performance.now()');
    await sleep(3000);
    const st = await b.ev('window.__stats(window.__slice(' + n0 + '))');
    const rec = await b.ev('window.__recover(' + n0 + ', ' + switchT + ', ' + (pre.median * 1.5).toFixed(2) + ')');
    s5.switchResult = sw;
    s5.window3s = { frames: st.n, frameMsMedian: round(st.median, 2), frameMsP95: round(st.p95, 2), worstFrameMs: round(st.max, 2) };
    s5.recovery = { ms: rec.ms, worstAfterSwitchMs: rec.worstMs, note: rec.note };
    if (w === 1920) await shot(b, 'docs/stage-10/sprint4-shots/' + TAG + '-stress-weather-' + season + '.png');
    out.weather.push(s5); console.log('S5', JSON.stringify({ vp: [w, h], season: season, target: target, sw: sw, worst: s5.window3s.worstFrameMs, rec: rec.ms, note: rec.note }));
  }
}); }
fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify(out, null, 2)); console.log('WROTE', OUT); process.exit(0);