import fs from 'node:fs'; import path from 'node:path';
import { launch, boot, ready, sampleWindow, perf, gc, shot, LOAD_INFO, median, pct, spread, round, sleep } from './lib.mjs';
const ARG = Object.fromEntries(process.argv.slice(2).map((a) => { const i = a.indexOf('='); return [a.slice(0, i), a.slice(i + 1)]; }));
const TAG = ARG.tag || 'after';
const PORT = Number(ARG.port || 5218);
const CHROME_PORT = Number(ARG.chromePort || 9337);
const OUT = ARG.out || 'debug/perf/results/matrix-' + TAG + '.json';
const ROUNDS = Number(ARG.rounds || 3); const FRAMES = Number(ARG.frames || 600); const LOADS = Number(ARG.loads || 5);
const VIEWPORTS = [[1920, 1080], [1600, 900], [1366, 768], [1280, 720], [1024, 768]];
const Q = '?seed=4242&pause=1&view=A&population=1200&weather=clear&at=10:00';
const BASE = 'http://localhost:' + PORT + '/' + Q;
const medianOf = (rows, key) => median(rows.map((r) => r[key]));
const rangeOf = (rows, key) => spread(rows.map((r) => r[key]));
const out = { build: TAG, url: BASE, headless: true, chrome: 'headless=new', startedAt: new Date().toISOString(), viewports: [] };
const b = await launch({ port: CHROME_PORT, width: 1920, height: 1080, dpr: 1 });
try {
  for (const [w, h] of VIEWPORTS) {
    const vp = { viewport: { width: w, height: h }, rounds: [], loads: [] };
    await boot(b, BASE, { width: w, height: h, dpr: 1, cold: true });
    await ready(b);
    vp.loads.push(await b.ev(LOAD_INFO));
    const gpu = (await perf(b)).gpu; vp.gpu = gpu;
    for (let r = 0; r < ROUNDS; r += 1) {
      const got = await sampleWindow(b, FRAMES, 120000);
      await gc(b);
      const p = await perf(b);
      vp.rounds.push({ round: r + 1, frames: got, fps: p.fps, frameMsAvg: p.frameMsAvg, frameMsP95: p.frameMsP95, frameMsMax: p.frameMsMax, windowSeconds: p.windowSeconds, drawCalls: p.drawCalls, triangles: p.triangles, heapMb: p.heapMb, geometries: p.geometries, textures: p.textures, programs: p.programs });
      if (r === 0) await shot(b, 'docs/stage-10/sprint4-shots/' + TAG + '-matrix-' + w + 'x' + h + '.png');
    }
    for (let l = 1; l < LOADS; l += 1) {
      await boot(b, BASE, { width: w, height: h, dpr: 1, cold: true });
      await ready(b); await sleep(1200);
      vp.loads.push(await b.ev(LOAD_INFO));
    }
    const keys = ['fps', 'frameMsAvg', 'frameMsP95', 'frameMsMax', 'drawCalls', 'triangles', 'heapMb'];
    vp.median = {}; vp.range = {};
    for (const k of keys) { vp.median[k] = round(medianOf(vp.rounds, k), 2); vp.range[k] = round(rangeOf(vp.rounds, k), 2); }
    vp.loadMedian = { loadEventEnd: round(medianOf(vp.loads, 'loadEventEnd'), 1), firstDrawAt: round(medianOf(vp.loads, 'firstDrawAt'), 1), firstDrawAfterLoad: round(median(vp.loads.map((x) => (x.firstDrawAt || 0) - (x.loadEventEnd || 0))), 1), totalEncodedBytes: medianOf(vp.loads, 'totalEncodedBytes'), resources: medianOf(vp.loads, 'resources') };
    vp.loadRange = { loadEventEnd: round(rangeOf(vp.loads, 'loadEventEnd'), 1), firstDrawAfterLoad: round(spread(vp.loads.map((x) => (x.firstDrawAt || 0) - (x.loadEventEnd || 0))), 1) };
    out.viewports.push(vp);
    console.log('VP', w + 'x' + h, JSON.stringify(vp.median), 'load', JSON.stringify(vp.loadMedian));
  }
} finally { await b.close(); }
fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
console.log('WROTE', OUT); process.exit(0);