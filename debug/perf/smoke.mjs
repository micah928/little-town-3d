import { launch, boot, ready, sampleWindow, perf, gc, shot, LOAD_INFO, round } from './lib.mjs';
const URL = 'http://localhost:5218/?seed=4242&pause=1&view=A&population=1200';
const b = await launch({ port: 9336, width: 1920, height: 1080, dpr: 1 });
try {
  await boot(b, URL, { width: 1920, height: 1080, dpr: 1, cold: true });
  await ready(b); const li = await b.ev(LOAD_INFO);
  const f = await sampleWindow(b, 600); await gc(b); const p = await perf(b);
  console.log('LOAD', JSON.stringify({ ...li, firstDrawAfterNav: li.firstDrawAt && li.loadEventEnd ? round(li.firstDrawAt - li.loadEventEnd, 1) : null }));
  console.log('PERF', JSON.stringify({ frames: f, fps: round(p.fps), avg: round(p.frameMsAvg), p95: round(p.frameMsP95), max: round(p.frameMsMax), dc: p.drawCalls, tris: p.triangles, heap: round(p.heapMb), gpu: p.gpu }));
  console.log('LOGS', JSON.stringify(b.logs.slice(0, 5)));
} finally { await b.close(); }
process.exit(0);