import fs from 'node:fs';
import { launch, boot, ready, sampleWindow, perf, gc, round } from './lib.mjs';
const b = await launch({ port: 9360, width: 1920, height: 1080, dpr: 1, gpu: 'swiftshader' });
const out = { build: 'after', mode: 'swiftshader-control (NOT evidence for 60 FPS)', viewport: [1920, 1080], frames: [] };
try {
  await boot(b, 'http://localhost:5218/?seed=4242&pause=1&view=A&population=1200&weather=clear&at=10:00', { width: 1920, height: 1080, dpr: 1 });
  await ready(b, 180000);
  const got = await sampleWindow(b, 300, 180000); await gc(b); const p = await perf(b);
  out.frames = got; out.fps = round(p.fps, 2); out.frameMsAvg = round(p.frameMsAvg, 2); out.frameMsP95 = round(p.frameMsP95, 2); out.frameMsMax = round(p.frameMsMax, 2); out.drawCalls = p.drawCalls; out.triangles = p.triangles; out.heapMb = round(p.heapMb, 1); out.gpu = p.gpu;
  console.log('SWIFTSHADER', JSON.stringify(out));
} finally { await b.close(); }
fs.mkdirSync('debug/perf/results', { recursive: true }); fs.writeFileSync('debug/perf/results/swiftshader-control.json', JSON.stringify(out, null, 2));
process.exit(0);